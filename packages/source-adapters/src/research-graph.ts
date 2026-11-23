import { z } from "zod";
import { normalizeDOI } from "../../shared-types/src/index.js";
import {
  graphLimits,
  type GraphEdge,
  type GraphNode,
  type GraphPage,
  type GraphPart,
} from "../../shared-types/src/intelligence.js";
import { request } from "./http.js";

const workID = /^(?:https:\/\/openalex\.org\/)?(W\d{1,20})$/i;
const authorID = /^(?:https:\/\/openalex\.org\/)?(A\d{1,20})$/i;
const topicID = /^(?:https:\/\/openalex\.org\/)?(T\d{1,20})$/i;
const key = (value: string, pattern: RegExp) =>
  pattern.exec(value)?.[1]?.toUpperCase();
export function graphPaperRef(input: string) {
  const raw = input.trim();
  const openAlex = key(raw, workID);
  if (openAlex) return openAlex;
  if (/^(?:pmid:\d{1,12}|pmcid:PMC\d{1,12})$/i.test(raw))
    return raw.toLowerCase();
  const doi = normalizeDOI(raw);
  return doi && doi.length <= 350 && !/[\u0000-\u001f\u007f]/.test(doi)
    ? `doi:${doi}`
    : null;
}

const entity = z.object({ id: z.string(), display_name: z.string().nullish() });
const work = z.object({
  id: z.string(),
  title: z.string().nullish(),
  doi: z.string().nullish(),
  ids: z.object({ pmid: z.string().nullish() }).nullish(),
  publication_year: z.number().int().min(1000).max(2200).nullish(),
  primary_topic: entity
    .extend({
      field: z.object({ display_name: z.string().nullish() }).nullish(),
    })
    .nullish(),
  authorships: z.array(z.object({ author: entity.nullish() })).nullish(),
  referenced_works: z.array(z.string()).nullish(),
  related_works: z.array(z.string()).nullish(),
});
type Work = z.infer<typeof work>;
const select =
  "id,title,doi,ids,publication_year,primary_topic,authorships,referenced_works,related_works";
const listSelect = "id,title,doi,ids,publication_year,primary_topic";
const pageSize = graphLimits.pageSize;
const paper = (entry: Work): GraphNode | null => {
  const id = key(entry.id, workID);
  if (!id) return null;
  const doi = normalizeDOI(entry.doi);
  const pmid = /(?:^|\/)(\d{1,12})\/?$/.exec(entry.ids?.pmid ?? "")?.[1];
  return {
    id,
    kind: "paper",
    label: entry.title?.trim().slice(0, 350) || id,
    ref:
      doi && doi.length <= 350
        ? `doi:${doi}`
        : pmid
          ? `pmid:${pmid}`
          : `https://openalex.org/${id}`,
    year: entry.publication_year ?? undefined,
    discipline:
      entry.primary_topic?.field?.display_name?.slice(0, 160) ?? undefined,
  };
};
const relationship = (
  from: string,
  to: string,
  kind: GraphEdge["kind"],
  via?: string,
): GraphEdge => ({
  from,
  to,
  kind,
  source: "OpenAlex",
  ...(via ? { via } : {}),
});

export function workDetails(entry: Work): GraphPage {
  const root = paper(entry);
  if (!root) throw Error("The source returned an invalid work identity.");
  const nodes: GraphNode[] = [root];
  const edges: GraphEdge[] = [];
  const authors = new Map<string, GraphNode>();
  for (const { author } of (entry.authorships ?? []).slice(0, 12)) {
    if (!author) continue;
    const id = key(author.id, authorID);
    if (id)
      authors.set(id, {
        id,
        kind: "author",
        label: author.display_name?.trim().slice(0, 350) || id,
      });
  }
  for (const [id, node] of authors) {
    nodes.push(node);
    edges.push(relationship(id, root.id, "author"));
  }
  const listed = [...authors.keys()];
  for (const [index, from] of listed.entries())
    for (const to of listed.slice(index + 1))
      edges.push(relationship(from, to, "coauthor", root.label));
  const topic = entry.primary_topic;
  const id = topic && key(topic.id, topicID);
  if (id) {
    nodes.push({
      id,
      kind: "topic",
      label: topic.display_name?.trim().slice(0, 350) || id,
      discipline: root.discipline,
    });
    edges.push(relationship(root.id, id, "topic"));
  }
  return {
    root: root.id,
    nodes,
    edges,
    nextPage: null,
    warnings:
      (entry.authorships?.length ?? 0) > 12
        ? ["Showing the first 12 indexed author positions for this paper."]
        : [],
  };
}

async function load(path: string, params: Record<string, string>) {
  const url = new URL("https://api.openalex.org/" + path);
  url.search = new URLSearchParams(params).toString();
  if (process.env.OPENALEX_API_KEY)
    url.searchParams.set("api_key", process.env.OPENALEX_API_KEY);
  return (await request(url, { redirect: "error" })).json() as Promise<unknown>;
}

async function works(filter: string, page: number, selected = listSelect) {
  const payload = z
    .object({
      results: z.array(z.unknown()),
      meta: z.object({ count: z.number() }).optional(),
    })
    .parse(
      await load("works", {
        filter,
        "per-page": String(pageSize),
        page: String(page),
        select: selected,
      }),
    );
  const entries = payload.results.slice(0, pageSize).flatMap((raw) => {
    const parsed = work.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
  return {
    entries,
    more: payload.meta
      ? page * pageSize < payload.meta.count
      : payload.results.length === pageSize,
  };
}

export async function openAlexGraph(
  reference: string,
  part: GraphPart,
  page: number,
): Promise<GraphPage | null> {
  const author = part === "authored" ? key(reference, authorID) : null;
  const topic = part === "topic" ? key(reference, topicID) : null;
  if (author || topic) {
    const id = author ?? topic!;
    const [metadata, results] = await Promise.all([
      load((author ? "authors/" : "topics/") + id, {
        select: "id,display_name",
      }),
      works(
        (author ? "authorships.author.id:" : "primary_topic.id:") + id,
        page,
      ),
    ]);
    const named = entity.parse(metadata);
    if (key(named.id, author ? authorID : topicID) !== id) return null;
    const root: GraphNode = {
      id,
      kind: author ? "author" : "topic",
      label: named.display_name?.trim().slice(0, 350) || id,
    };
    const nodes = results.entries
      .map(paper)
      .filter((value): value is GraphNode => !!value);
    return {
      root: id,
      nodes: [root, ...nodes],
      edges: nodes.map((node) =>
        author
          ? relationship(id, node.id, "author")
          : relationship(node.id, id, "topic"),
      ),
      nextPage: results.more && page < graphLimits.pages ? page + 1 : null,
      warnings: [],
    };
  }
  if (part === "authored" || part === "topic") return null;
  const id = graphPaperRef(reference);
  if (!id) return null;
  const path = id.split("/").map(encodeURIComponent).join("/");
  const raw = await load("works/" + path, { select }).catch(
    (error: unknown) => {
      if (error instanceof Error && error.message === "Provider HTTP 404")
        return null;
      throw error;
    },
  );
  if (raw === null) return null;
  const entry = work.parse(raw);
  const root = paper(entry);
  if (!root) return null;
  if (part === "details") return workDetails(entry);
  const requested = [
    ...new Set(
      (part === "references"
        ? entry.referenced_works
        : (entry.related_works ?? [])
      )
        ?.map((ref) => key(ref, workID))
        .filter((ref): ref is string => !!ref && ref !== root.id) ?? [],
    ),
  ];
  const batch = requested.slice((page - 1) * pageSize, page * pageSize);
  const result =
    part === "citing"
      ? await works(`cites:${root.id}`, page)
      : batch.length
        ? await works("ids.openalex:" + batch.join("|"), 1)
        : { entries: [], more: false };
  const nodes = [
    ...new Map(
      result.entries.flatMap((raw) => {
        const item = paper(raw);
        return item &&
          item.id !== root.id &&
          (part === "citing" || batch.includes(item.id))
          ? [[item.id, item] as const]
          : [];
      }),
    ).values(),
  ];
  const edges = nodes.map((item) =>
    part === "citing"
      ? relationship(item.id, root.id, "cites")
      : relationship(
          root.id,
          item.id,
          part === "related" ? "related" : "cites",
        ),
  );
  const more =
    part === "citing" ? result.more : page * pageSize < requested.length;
  return {
    root: root.id,
    nodes: [root, ...nodes],
    edges,
    nextPage: more && page < graphLimits.pages ? page + 1 : null,
    warnings:
      part !== "citing" && batch.length > nodes.length
        ? ["Some indexed neighbors did not resolve to available records."]
        : [],
  };
}
