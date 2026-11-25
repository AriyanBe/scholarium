import { parsePubMed } from "./pubmed.js";
import {
  normalizeDOI,
  normalizePMID,
  type Paper,
  type SourceAdapter,
  type SearchOptions,
} from "../../shared-types/src/index.js";
import { json, ProviderHTTPError, request } from "./http.js";
import { z } from "zod";
const plain = (v: unknown): string =>
  typeof v === "string" ? v.replace(/<[^>]*>/g, "").trim() : "";
const source = (provider: string, id: string, url: string) => [
  { provider, id, url, retrievedAt: new Date().toISOString() },
];
const date = (parts: any): string | null =>
  Array.isArray(parts) && Number.isInteger(parts[0])
    ? parts
        .map((v: number, i: number) =>
          i === 0 ? String(v) : String(v).padStart(2, "0"),
        )
        .join("-")
    : null;
export function publicationKind(type: unknown): Paper["kind"] {
  switch (type) {
    case "monograph": case "edited-book": case "reference-book": case "book": return "book";
    case "book-chapter": case "book-section": case "reference-entry": return "book chapter";
    case "journal-article": case "article": return "article";
    case "review": return "review";
    case "posted-content": case "preprint": return "preprint";
    default: return "other";
  }
}
export class Crossref implements SourceAdapter {
  name = "crossref";
  async search(o: SearchOptions) {
    const doi = normalizeDOI(o.query);
    const u = new URL(
      "https://api.crossref.org/works" +
        (doi ? "/" + encodeURIComponent(doi) : ""),
    );
    if (!doi) {
      u.searchParams.set("query", o.query);
      u.searchParams.set("sort", "score");
      u.searchParams.set("order", "desc");
      u.searchParams.set("rows", String(o.limit ?? 20));
      if (o.yearFrom)
        u.searchParams.set("filter", `from-pub-date:${o.yearFrom}-01-01`);
      u.searchParams.set("cursor", o.cursor ?? "*");
    }
    if (process.env.CONTACT_EMAIL)
      u.searchParams.set("mailto", process.env.CONTACT_EMAIL);
    const data = await json(u).catch((error) => {
      if (doi && error instanceof ProviderHTTPError && error.status === 404)
        return null;
      throw error;
    });
    if (!data) return { papers: [] };
    const items = doi ? [data.message] : data.message.items;
    return {
      cursor: doi
        ? undefined
        : (data.message["next-cursor"] as string | undefined),
      papers: items.map((x: any): Paper => ({
        id: `crossref:${x.DOI}`,
        title: plain(x.title?.[0]) || "Untitled record",
        authors: (x.author ?? []).map((a: any) =>
          [a.given, a.family].filter(Boolean).join(" "),
        ),
        abstract: plain(x.abstract),
        journal: x["container-title"]?.[0] ?? "",
        published: date(x.published?.["date-parts"]?.[0]),
        doi: normalizeDOI(x.DOI),
        pmid: null,
        kind: publicationKind(x.type),
        openAccess: false,
        retracted: false,
        citations: x["is-referenced-by-count"] ?? null,
        sources: source(this.name, x.DOI, x.URL),
        access: [{ url: x.URL, kind: "publisher", license: null }],
      })),
    };
  }
}
export class OpenAlex implements SourceAdapter {
  name = "openalex";
  async search(o: SearchOptions) {
    const result = await openAlexWorks(o);
    return {
      cursor: result.cursor,
      papers: result.works.map((work) => work.paper),
    };
  }
}
type OpenAlexWork = {
  paper: Paper;
  field: string | null;
  topic: string | null;
  authors: { id: string; name: string }[];
};
export async function openAlexWorks(
  o: SearchOptions,
): Promise<{ cursor?: string; works: OpenAlexWork[] }> {
  const u = new URL("https://api.openalex.org/works");
  const doi = !o.semantic ? normalizeDOI(o.query) : null;
  const doiFilter =
    doi && !/[,|!]/.test(doi) ? `doi:https://doi.org/${doi}` : null;
  if (o.query && !doiFilter)
    u.searchParams.set(o.semantic ? "search.semantic" : "search", o.query);
  u.searchParams.set("per-page", String(o.limit ?? 20));
  if (!o.semantic) u.searchParams.set("cursor", o.cursor ?? "*");
  if (process.env.OPENALEX_API_KEY)
    u.searchParams.set("api_key", process.env.OPENALEX_API_KEY);
  const filters = [];
  if (doiFilter) filters.push(doiFilter);
  if (o.authorIds?.length)
    filters.push(`authorships.author.id:${o.authorIds.join("|")}`);
  if (o.sourceIds?.length)
    filters.push(`primary_location.source.id:${o.sourceIds.join("|")}`);
  if (
    !o.semantic &&
    (o.sort || o.authorIds?.length || o.sourceIds?.length || o.publishedFrom)
  )
    u.searchParams.set("sort", o.sort ?? "publication_date:desc");
  if (o.yearFrom) filters.push(`publication_year:>${o.yearFrom - 1}`);
  if (o.publishedFrom) filters.push(`from_publication_date:${o.publishedFrom}`);
  if (o.publishedTo) filters.push(`to_publication_date:${o.publishedTo}`);
  if (o.discipline && !o.semantic)
    filters.push(`primary_topic.field.id:${o.discipline}`);
  if (o.articleKind) filters.push(`type:${o.articleKind}`);
  if (o.cites) filters.push(`cites:${o.cites}`);
  if (o.workIds?.length) filters.push(`ids.openalex:${o.workIds.join("|")}`);
  if (o.openAccess) filters.push("is_oa:true");
  if (filters.length) u.searchParams.set("filter", filters.join(","));
  const data = await (
    await request(u, { redirect: "error" }, o.semantic ? 1100 : 400)
  ).json();
  if (!Array.isArray(data.results))
    throw Error("Invalid OpenAlex works response");
  return {
    cursor: data.meta?.next_cursor as string | undefined,
    works: data.results.slice(0, o.limit ?? 20).flatMap((x: any) => {
      if (
        typeof x?.id !== "string" ||
        !/^https:\/\/openalex\.org\/W\d+$/.test(x.id)
      )
        return [];
      const words: string[] = [];
      for (const [word, positions] of Object.entries(
        x.abstract_inverted_index ?? {},
      ))
        for (const pos of positions as number[])
          if (pos < 50000) words[pos] = word;
      const paper: Paper = {
        id: x.id,
        title: x.title ?? "Untitled record",
        authors: (x.authorships ?? [])
          .map((a: any) => a?.author?.display_name)
          .filter((name: unknown): name is string => typeof name === "string")
          .slice(0, 1000),
        abstract: words.join(" "),
        journal: x.primary_location?.source?.display_name ?? "",
        published: x.publication_date ?? null,
        doi: normalizeDOI(x.doi),
        pmid: normalizePMID(x.ids?.pmid?.split("/").filter(Boolean).pop()),
        ...(/^PMC\d+$/.test(
          x.ids?.pmcid?.split("/").filter(Boolean).pop() ?? "",
        )
          ? { pmcid: x.ids.pmcid.split("/").filter(Boolean).pop() }
          : {}),
        kind: publicationKind(x.type),
        openAccess: !!x.open_access?.is_oa,
        retracted: !!x.is_retracted,
        citations: x.cited_by_count ?? null,
        sources: source("openalex", x.id, x.id),
        access: (x.locations ?? [])
          .filter((l: any) => l.is_oa && (l.pdf_url || l.landing_page_url))
          .map((l: any) => ({
            url: l.pdf_url || l.landing_page_url,
            kind: "open-access",
            license: l.license ?? null,
          })),
      };
      return [
        {
          paper,
          field:
            typeof x.primary_topic?.field?.id === "string"
              ? (x.primary_topic.field.id.split("/").pop() ?? null)
              : null,
          topic:
            typeof x.primary_topic?.display_name === "string"
              ? x.primary_topic.display_name
              : null,
          authors: (x.authorships ?? []).slice(0, 100).flatMap((a: any) => {
            const id =
              typeof a?.author?.id === "string"
                ? /^https:\/\/openalex\.org\/(A\d+)$/.exec(a.author.id)?.[1]
                : null;
            return id && typeof a.author.display_name === "string"
              ? [{ id, name: a.author.display_name as string }]
              : [];
          }) as { id: string; name: string }[],
        },
      ];
    }),
  };
}
export class PubMed implements SourceAdapter {
  name = "pubmed";
  async search(o: SearchOptions) {
    const offset = Number(o.cursor ?? 0);
    if (
      !/^\d+$/.test(o.cursor ?? "0") ||
      !Number.isSafeInteger(offset) ||
      offset >= 10_000
    )
      throw Error("Invalid PubMed cursor");
    const limit = Math.min(o.limit ?? 20, 100, 10_000 - offset);
    const id = /^\d{1,12}$/.test(o.query.trim())
      ? normalizePMID(o.query)
      : null;
    const doi = normalizeDOI(o.query);
    const term = id
      ? `${id}[uid]`
      : doi && !/["\[\]]/.test(doi)
        ? `"${doi}"[aid]`
        : o.query;
    const base = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
    const u = new URL(base + "esearch.fcgi");
    u.search = new URLSearchParams({
      db: "pubmed",
      term,
      retmode: "json",
      retmax: String(limit),
      retstart: String(offset),
      tool: "Scholarium",
    }).toString();
    const from = [
      o.yearFrom ? `${o.yearFrom}-01-01` : "",
      o.publishedFrom ?? "",
    ]
      .sort()
      .at(-1);
    if (from) {
      u.searchParams.set("datetype", "pdat");
      u.searchParams.set("mindate", from.replaceAll("-", "/"));
      u.searchParams.set("maxdate", o.publishedTo?.replaceAll("-", "/") ?? "3000/12/31");
    }
    if (o.sort === "publication_date:desc") u.searchParams.set("sort", "pub date");
    const search = async () => {
      const response = await pubmedRequest(u);
      return pubmedSearchResponse.parse(await response.json()).esearchresult;
    };
    const exactTitle = /^"([^"\[\]]+)"\[(?:title|ti)\]$/i.exec(
      o.query.trim(),
    )?.[1];
    let result = await search();
    const useProximity = Boolean(
      exactTitle && !result.idlist.length && Number(result.count) === 0,
    );
    if (exactTitle && useProximity) {
      u.searchParams.set("term", `"${exactTitle}"[Title:~0]`);
      result = await search();
    }
    const ids = result.idlist.slice(0, limit);
    if (!ids.length) return { papers: [] };
    const f = new URL(base + "efetch.fcgi");
    f.search = new URLSearchParams({
      db: "pubmed",
      id: ids.join(","),
      retmode: "xml",
      tool: "Scholarium",
    }).toString();
    const xml = await (await pubmedRequest(f)).text();
    if (!/<PubmedArticleSet[\s>]/.test(xml))
      throw Error("Invalid PubMed article response");
    const byId = new Map(parsePubMed(xml).map((paper) => [paper.pmid, paper]));
    const titleKey = (title: string) =>
      title
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
    const next = offset + ids.length;
    return {
      cursor:
        next < Math.min(Number(result.count), 10_000)
          ? String(next)
          : undefined,
      papers: ids.flatMap((identifier) => {
        const paper = byId.get(identifier);
        return paper &&
          (!exactTitle || titleKey(exactTitle) === titleKey(paper.title))
          ? [paper]
          : [];
      }),
    };
  }
}
const pubmedSearchResponse = z.object({
  esearchresult: z.object({
    idlist: z.array(z.string().regex(/^\d{1,12}$/)).max(100),
    count: z.string().regex(/^\d+$/),
  }),
});

function pubmedRequest(url: URL) {
  if (process.env.NCBI_API_KEY)
    url.searchParams.set("api_key", process.env.NCBI_API_KEY);
  if (process.env.CONTACT_EMAIL)
    url.searchParams.set("email", process.env.CONTACT_EMAIL);
  return request(url, { redirect: "error" });
}
export const adapters: SourceAdapter[] = [
  new PubMed(),
  new OpenAlex(),
  new Crossref(),
];
