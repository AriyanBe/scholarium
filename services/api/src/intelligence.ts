import type { ApiRouter, ApiRequest } from "./transport.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  paperSchema,
  normalizeDOI,
  type Paper,
} from "../../../packages/shared-types/src/index.js";
import {
  graphLimits,
  graphPart,
  researchArtifact,
  type GraphPage,
  type ComparisonCell,
  type ComparisonColumn,
  type ComparisonEvidence,
} from "../../../packages/shared-types/src/intelligence.js";
import {
  canonicalPaperId,
  safeExternalURL,
  type FullText,
} from "../../../packages/shared-types/src/web.js";
import {
  graphPaperRef,
  openAlexGraph,
} from "../../../packages/source-adapters/src/research-graph.js";
import { MetadataCache } from "./cache.js";

const fail = (message: string, statusCode: number) =>
  Object.assign(Error(message), { statusCode });
const uuid = z.uuid();
export function toComparisonPaper(paper: Paper): ComparisonColumn["paper"] {
  return {
    ref: canonicalPaperId(paper),
    title: paper.title.slice(0, 350),
    authors: paper.authors.join(", ").slice(0, 400),
    journal: paper.journal.slice(0, 250),
    published: paper.published?.slice(0, 20) ?? null,
    doi: paper.doi?.slice(0, 350) ?? null,
    citations: paper.citations,
  };
}
const graphQuery = z.object({
  ref: z.string().trim().min(1).max(400),
  part: graphPart.default("details"),
  page: z.coerce.number().int().min(1).max(graphLimits.pages).default(1),
});
const sectionFields: [ComparisonCell["field"], RegExp][] = [
  ["question", /^(objective|research question|aims?|purpose)s?$/i],
  ["hypothesis", /^hypothes[ie]s$/i],
  [
    "methods",
    /^(methods?|methodology|materials and methods|design and methods)$/i,
  ],
  ["sample", /^(sample size|study population|participants|sample)$/i],
  ["datasets", /^(data sources?|datasets?|data availability)$/i],
  ["results", /^results?$/i],
  [
    "limitations",
    /^(limitations|study limitations|strengths and limitations)$/i,
  ],
  ["conclusions", /^conclusions?$/i],
];
function excerpt(value: string) {
  const cleaned = value.trim().replace(/\s+/g, " ");
  return cleaned.length > 260
    ? cleaned.slice(0, 259).replace(/\s+\S*$/, "") + "…"
    : cleaned;
}

function paperSource(paper: Paper) {
  if (paper.doi)
    return (
      "https://doi.org/" +
      paper.doi.split("/").map(encodeURIComponent).join("/")
    );
  if (paper.pmid)
    return (
      "https://pubmed.ncbi.nlm.nih.gov/" + encodeURIComponent(paper.pmid) + "/"
    );
  return (
    paper.sources.map(({ url }) => safeExternalURL(url)).find(Boolean) ?? null
  );
}

export function comparisonEvidenceFor(paper: Paper, article: FullText | null) {
  const cells = new Map<ComparisonCell["field"], ComparisonCell>();
  const sources: ComparisonEvidence[] = [];
  const add = (
    heading: string,
    passage: string,
    source: ComparisonEvidence,
  ) => {
    const field = sectionFields.find(([, pattern]) =>
      pattern.test(heading.trim()),
    )?.[0];
    const text = excerpt(passage);
    if (field && text && !cells.has(field))
      cells.set(field, { field, text, source, origin: "source excerpt" });
  };
  const original = paperSource(paper);
  if (original && paper.abstract.trim()) {
    const source = {
      locator: "Abstract",
      kind: "abstract",
      url: original,
    } as const;
    sources.push(source);
    // Only explicitly labeled abstract sections are attributed to evidence categories.
    const labels = [
      ...paper.abstract.matchAll(
        /(?:^|[\n.!?]\s+)([A-Za-z][A-Za-z &-]{1,36}):\s*/g,
      ),
    ];
    labels.forEach((label, index) => {
      const start = (label.index ?? 0) + label[0].length;
      add(label[1]!, paper.abstract.slice(start, labels[index + 1]?.index), {
        ...source,
        locator: "Abstract · " + label[1],
      });
    });
  }
  const originalArticle = safeExternalURL(article?.source);
  if (article?.available && originalArticle) {
    for (const [index, section] of article.sections.slice(0, 60).entries()) {
      const locator = `Section ${index + 1} · ${section.heading.slice(0, 170)}`;
      const source = {
        locator,
        kind: "full text",
        url: originalArticle,
      } as const;
      sources.push(source);
      if (section.paragraphs[0])
        add(section.heading, section.paragraphs[0], {
          ...source,
          locator: locator + " · paragraph 1",
        });
    }
  }
  return {
    column: { paper: toComparisonPaper(paper), cells: [...cells.values()] },
    sources,
  };
}

type Auth = (
  req: ApiRequest,
) => Promise<{ user: { id: string }; db: SupabaseClient }>;
export function registerIntelligence(
  app: Pick<ApiRouter, "get" | "post" | "delete">,
  auth: Auth,
  resolvePaper: (ref: string) => Promise<Paper>,
  article: (doi: string) => Promise<FullText>,
  graph = openAlexGraph,
) {
  const graphCache = new MetadataCache<GraphPage | null>(30 * 60_000, 180);
  let activeGraphs = 0;
  const limited = {
    config: { rateLimit: { max: 24, timeWindow: "1 minute" } },
  };
  async function ownedProject(
    db: SupabaseClient,
    owner: string,
    project: string,
  ) {
    const result = await db
      .from("research_projects")
      .select("id,title")
      .eq("id", project)
      .eq("user_id", owner)
      .maybeSingle();
    if (result.error) throw fail("The project could not be checked.", 503);
    if (!result.data) throw fail("Private project unavailable.", 404);
    return result.data;
  }
  app.get("/v1/research-graph", limited, async (req) => {
    await auth(req);
    const { ref, part, page } = graphQuery.parse(req.query);
    const input =
      part === "authored"
        ? /^A\d{1,20}$/.test(ref)
          ? ref
          : null
        : part === "topic"
          ? /^T\d{1,20}$/.test(ref)
            ? ref
            : null
          : graphPaperRef(ref);
    if (!input)
      throw fail("Enter an OpenAlex identifier, DOI, PMID, or PMCID.", 400);
    const result = await graphCache.get(
      `${input}:${part}:${page}`,
      async () => {
        if (activeGraphs >= 6)
          throw fail("Graph provider is busy. Try again shortly.", 429);
        activeGraphs++;
        try {
          return await graph(input, part, page);
        } finally {
          activeGraphs--;
        }
      },
    );
    if (!result) throw fail("This work has no matching OpenAlex record.", 404);
    return result;
  });
  app.get("/v1/research-papers", async (req) => {
    const { db, user } = await auth(req);
    const { project, offset } = z
      .object({
        project: uuid.optional(),
        offset: z.coerce.number().int().min(0).max(1000).default(0),
      })
      .parse(req.query);
    let title = "Personal library";
    let items: unknown[];
    if (project) {
      title = (await ownedProject(db, user.id, project)).title;
      const result = await db
        .from("project_entries")
        .select("saved_papers(metadata)")
        .eq("project_id", project)
        .eq("kind", "paper")
        .eq("user_id", user.id)
        .order("id")
        .range(offset, offset + 40);
      if (result.error) throw fail("Linked papers could not be loaded.", 503);
      items = (
        result.data as unknown as {
          saved_papers: { metadata: unknown } | null;
        }[]
      ).map((row) => row.saved_papers?.metadata);
    } else {
      const result = await db
        .from("saved_papers")
        .select("metadata")
        .eq("user_id", user.id)
        .order("id")
        .range(offset, offset + 40);
      if (result.error) throw fail("Library papers could not be loaded.", 503);
      items = result.data.map((row) => row.metadata);
    }
    return {
      title,
      next: items.length > 40 && offset < 1000 ? offset + 40 : null,
      papers: items.slice(0, 40).flatMap((item) => {
        const valid = paperSchema.safeParse(item);
        return valid.success ? [toComparisonPaper(valid.data)] : [];
      }),
    };
  });
  app.get("/v1/comparison-evidence", limited, async (req) => {
    const { db, user } = await auth(req);
    const { ref } = z
      .object({ ref: z.string().trim().min(1).max(400) })
      .parse(req.query);
    const { data, error } = await db
      .from("saved_papers")
      .select("metadata")
      .eq("user_id", user.id)
      .eq("paper_id", ref)
      .maybeSingle();
    if (error) throw fail("The saved paper could not be checked.", 503);
    const saved = paperSchema.safeParse(data?.metadata);
    const paper = saved.success ? saved.data : await resolvePaper(ref);
    const doi = normalizeDOI(paper.doi);
    let full: FullText | null = null;
    let warning = "";
    if (doi && !doi.includes('"')) {
      try {
        full = await article(doi);
        if (!full.available)
          warning =
            "Structured full text was unavailable. Only available abstract evidence is shown.";
      } catch {
        warning =
          "Structured full text could not be loaded. You can add evidence manually.";
      }
    } else warning = "This record has no DOI for structured full-text lookup.";
    return { ...comparisonEvidenceFor(paper, full), warning };
  });
  app.get("/v1/research-artifact", async (req) => {
    const { db, user } = await auth(req);
    const { project, id } = z
      .object({ project: uuid, id: uuid })
      .parse(req.query);
    await ownedProject(db, user.id, project);
    const result = await db
      .from("project_entries")
      .select("title,body")
      .eq("id", id)
      .eq("project_id", project)
      .eq("user_id", user.id)
      .in("kind", ["graph", "comparison"])
      .maybeSingle();
    if (result.error)
      throw fail("The saved workspace could not be loaded.", 503);
    if (!result.data) throw fail("Saved workspace unavailable.", 404);
    const artifact = researchArtifact.safeParse(JSON.parse(result.data.body));
    if (!artifact.success)
      throw fail("This snapshot uses an unsupported format.", 422);
    return { title: result.data.title, artifact: artifact.data };
  });
  app.post("/v1/research-artifact", limited, async (req, reply) => {
    const { db, user } = await auth(req);
    const { project, title, artifact } = z
      .object({
        project: uuid,
        title: z.string().trim().min(1).max(200),
        artifact: researchArtifact,
      })
      .parse(req.body);
    await ownedProject(db, user.id, project);
    const body = JSON.stringify(artifact);
    if (Buffer.byteLength(body) > 192000)
      throw fail(
        "This snapshot is too large. Remove some entries before saving.",
        413,
      );
    const result = await db
      .from("project_entries")
      .insert({ project_id: project, kind: artifact.kind, title, body })
      .select("id")
      .single();
    if (result.error) throw fail("The snapshot could not be saved.", 503);
    return reply.code(201).send(result.data);
  });
}
