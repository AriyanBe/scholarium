import type { ApiRouter, ApiRequest } from "./transport.js";
import { z } from "zod";
import {
  deduplicate,
  paperSchema,
  type Paper,
  type SearchOptions,
} from "../../../packages/shared-types/src/index.js";
import {
  canonicalPaperId,
  researchDisciplines,
  type AdvancedSearchResult,
  type AuthorTimeline,
  type SearchResult,
  type TrendingResult,
} from "../../../packages/shared-types/src/web.js";
import { openAlexWorks } from "../../../packages/source-adapters/src/index.js";
import { request } from "../../../packages/source-adapters/src/http.js";
import { MetadataCache } from "./cache.js";

const discipline = z.enum(
  Object.keys(researchDisciplines) as [
    keyof typeof researchDisciplines,
    ...(keyof typeof researchDisciplines)[],
  ],
);
const filters = z.object({
  discipline: discipline.optional(),
  sourceId: z
    .string()
    .regex(/^S\d{1,20}$/)
    .optional(),
});
const advanced = filters.extend({
  q: z.string().trim().min(1).max(2000),
  authorId: z
    .string()
    .regex(/^A\d{1,20}$/)
    .optional(),
  kind: z.enum(["article", "review", "preprint"]).optional(),
  yearFrom: z.coerce.number().int().min(1600).max(2100).optional(),
  openAccess: z.enum(["true", "false"]).optional(),
  mode: z.enum(["hybrid", "keyword"]).default("keyword"),
  sort: z.enum(["relevance", "newest", "citations"]).default("relevance"),
  page: z.coerce.number().int().min(1).max(20).default(1),
});
type Ranked = Paper & { reasons: string[] };
type Work = Awaited<ReturnType<typeof openAlexWorks>>["works"][number];
type LookupWorks = (options: SearchOptions) => ReturnType<typeof openAlexWorks>;
const same = (a: Paper, b: Paper) =>
  a.id === b.id ||
  Boolean(a.doi && a.doi === b.doi) ||
  Boolean(a.pmid && a.pmid === b.pmid);

export function hybridRanking(
  lexical: Paper[],
  semantic: Paper[],
  sort: z.infer<typeof advanced>["sort"],
): Ranked[] {
  return deduplicate([...lexical, ...semantic])
    .map((paper) => {
      const textRank = lexical.findIndex((item) => same(item, paper));
      const semanticRank = semantic.findIndex((item) => same(item, paper));
      const score =
        (textRank < 0 ? 0 : 1 / (20 + textRank)) +
        (semanticRank < 0 ? 0 : 1 / (20 + semanticRank));
      const reasons = [
        ...(textRank >= 0 ? [`Keyword match #${textRank + 1}`] : []),
        ...(semanticRank >= 0
          ? [`Semantic match #${semanticRank + 1} · OpenAlex`]
          : []),
      ];
      return { paper: { ...paper, reasons }, score };
    })
    .sort((a, b) => {
      const order =
        sort === "newest"
          ? (b.paper.published ?? "").localeCompare(a.paper.published ?? "")
          : sort === "citations"
            ? (b.paper.citations ?? -1) - (a.paper.citations ?? -1)
            : 0;
      return (
        order ||
        b.score - a.score ||
        canonicalPaperId(a.paper).localeCompare(canonicalPaperId(b.paper))
      );
    })
    .map(({ paper }) => paper);
}

export function trendingRanking(
  papers: Paper[],
  days: number,
  now: number,
): Ranked[] {
  const day = 86_400_000;
  return deduplicate(papers)
    .flatMap((paper) => {
      if (
        !paper.published ||
        !/^\d{4}-\d{2}-\d{2}$/.test(paper.published) ||
        !paper.citations ||
        paper.retracted
      )
        return [];
      const age = (now - Date.parse(paper.published)) / day;
      if (!Number.isFinite(age) || age < 0 || age >= days + 1) return [];
      const score = paper.citations / Math.max(7, age);
      return [{ paper, score }];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.paper.published ?? "").localeCompare(a.paper.published ?? "") ||
        canonicalPaperId(a.paper).localeCompare(canonicalPaperId(b.paper)),
    )
    .slice(0, 25)
    .map(({ paper, score }) => ({
      ...paper,
      reasons: [
        `${paper.citations} indexed citations · ${score.toFixed(2)} per publication day (7-day minimum)`,
      ],
    }));
}

export function authorConnections(works: Work[], id: string) {
  const topics = new Map<string, number>();
  const coauthors = new Map<
    string,
    { id: string; name: string; count: number }
  >();
  for (const work of works) {
    if (work.topic) topics.set(work.topic, (topics.get(work.topic) ?? 0) + 1);
    for (const author of new Map(
      work.authors.map((author) => [author.id, author]),
    ).values()) {
      if (author.id === id) continue;
      coauthors.set(author.id, {
        ...author,
        count: (coauthors.get(author.id)?.count ?? 0) + 1,
      });
    }
  }
  return {
    topics: [...topics]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 6),
    coauthors: [...coauthors.values()]
      .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
      .slice(0, 8),
  };
}

const authorMetadata = z.object({
  id: z.string().regex(/^https:\/\/openalex\.org\/A\d{1,20}$/),
  display_name: z.string().min(1).max(500),
  orcid: z
    .string()
    .regex(/^https:\/\/orcid\.org\/\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/)
    .nullable()
    .optional(),
  last_known_institutions: z
    .array(z.object({ display_name: z.string() }))
    .nullable()
    .optional(),
  counts_by_year: z
    .array(
      z.object({
        year: z.number().int(),
        works_count: z.number().int().nonnegative(),
      }),
    )
    .optional(),
});
const authorID = z.string().regex(/^(A\d{1,20}|\d{4}-\d{4}-\d{4}-\d{3}[\dX])$/);
async function getAuthor(id: string) {
  const url = new URL(
    "https://api.openalex.org/authors/" +
      (id.startsWith("A") ? id : "orcid:" + id),
  );
  url.searchParams.set(
    "select",
    "id,display_name,orcid,last_known_institutions,counts_by_year",
  );
  if (process.env.OPENALEX_API_KEY)
    url.searchParams.set("api_key", process.env.OPENALEX_API_KEY);
  return authorMetadata.parse(
    await (await request(url, { redirect: "error" })).json(),
  );
}

export function registerDiscovery(
  app: Pick<ApiRouter, "get" | "post" | "delete">,
  auth: (request: ApiRequest) => Promise<unknown>,
  keyword: (options: SearchOptions) => Promise<SearchResult>,
  works: LookupWorks = openAlexWorks,
) {
  const results = new MetadataCache<{
    papers: Ranked[];
    warnings: string[];
    mode: AdvancedSearchResult["mode"];
  }>(5 * 60_000, 50);
  const trends = new MetadataCache<TrendingResult>(60 * 60_000, 35);
  const identities = new MetadataCache<z.infer<typeof authorMetadata>>(
    60 * 60_000,
    100,
  );
  const timelines = new MetadataCache<AuthorTimeline>(10 * 60_000, 100);
  const limited = {
    config: { rateLimit: { max: 12, timeWindow: "1 minute" } },
  };
  app.get(
    "/v1/advanced-search",
    limited,
    async (req): Promise<AdvancedSearchResult> => {
      await auth(req);
      const { page, ...q } = advanced.parse(req.query);
      const { papers, warnings, mode } = await results.get(
        JSON.stringify(q),
        async () => {
          const options: SearchOptions = {
            query: q.q.slice(0, 500),
            yearFrom: q.yearFrom,
            openAccess: q.openAccess === "true",
            limit: 40,
            authorIds: q.authorId ? [q.authorId] : undefined,
            sourceIds: q.sourceId ? [q.sourceId] : undefined,
            discipline: q.discipline,
            articleKind: q.kind,
          };
          const restrict = q.authorId || q.sourceId || q.discipline;
          const semanticEnabled =
            q.mode === "hybrid" &&
            process.env.OPENALEX_SEMANTIC_SEARCH === "true" &&
            Boolean(process.env.OPENALEX_API_KEY);
          const [lexical, semantic] = await Promise.allSettled([
            restrict
              ? works(options).then(({ works }) => ({
                  papers: works.map(({ paper }) => paper),
                  warnings: [],
                }))
              : keyword(options),
            semanticEnabled
              ? works({ ...options, semantic: true, query: q.q, limit: 50 })
              : Promise.resolve(null),
          ]);
          const semanticWorks =
            semantic.status === "fulfilled" ? semantic.value?.works : undefined;
          const semanticPapers =
            semanticWorks
              ?.filter((work) => !q.discipline || work.field === q.discipline)
              .map(({ paper }) => paper) ?? [];
          const filterKind = (papers: Paper[]) =>
            q.kind ? papers.filter((paper) => paper.kind === q.kind) : papers;
          const warning =
            q.mode === "hybrid" && !semanticWorks
              ? [
                  semanticEnabled
                    ? "Semantic search is temporarily unavailable. Showing keyword matches."
                    : "Semantic search is disabled for this deployment. Showing keyword matches.",
                ]
              : [];
          return {
            mode: semanticWorks ? "hybrid" : "keyword",
            papers: hybridRanking(
              filterKind(
                lexical.status === "fulfilled" ? lexical.value.papers : [],
              ),
              filterKind(semanticPapers),
              q.sort,
            ),
            warnings: [
              ...warning,
              ...(lexical.status === "fulfilled"
                ? lexical.value.warnings
                : [
                    "The filtered keyword provider is temporarily unavailable.",
                  ]),
            ],
          };
        },
      );
      return {
        mode,
        warnings,
        papers: papers.slice((page - 1) * 15, page * 15),
        total: papers.length,
        page,
      };
    },
  );
  app.get("/v1/trending", limited, async (req): Promise<TrendingResult> => {
    const query = z
      .object({ discipline, days: z.enum(["7", "30", "90"]) })
      .parse(req.query);
    const now = Date.parse(new Date().toISOString().slice(0, 10));
    return trends.get(`${now}:${query.discipline}:${query.days}`, async () => {
      const publishedFrom = new Date(
        now - (Number(query.days) - 1) * 86_400_000,
      )
        .toISOString()
        .slice(0, 10);
      const { works: candidates } = await works({
        query: "",
        discipline: query.discipline,
        publishedFrom,
        sort: "cited_by_count:desc",
        limit: 80,
      });
      return {
        papers: trendingRanking(
          candidates.map(({ paper }) => paper),
          Number(query.days) - 1,
          now,
        ),
      };
    });
  });
  app.get(
    "/v1/author-timeline",
    limited,
    async (req): Promise<AuthorTimeline> => {
      const query = filters
        .extend({ id: authorID, cursor: z.string().min(1).max(300).optional() })
        .parse(req.query);
      const author = await identities.get(query.id, () => getAuthor(query.id));
      const id = author.id.split("/").pop()!;
      if (query.id !== id && author.orcid !== `https://orcid.org/${query.id}`) {
        throw Object.assign(
          Error("The provider returned a different author identifier."),
          { statusCode: 404 },
        );
      }
      return timelines.get(JSON.stringify({ ...query, id }), async () => {
        const page = await works({
          query: "",
          authorIds: [id],
          sort: "publication_date:desc",
          limit: 20,
          cursor: query.cursor,
          discipline: query.discipline,
          sourceIds: query.sourceId ? [query.sourceId] : undefined,
        });
        const verified = page.works.filter((work) =>
          work.authors.some((coauthor) => coauthor.id === id),
        );
        return {
          id,
          name: author.display_name,
          orcid: author.orcid ?? null,
          affiliations:
            author.last_known_institutions
              ?.slice(0, 10)
              .map((item) => item.display_name) ?? [],
          years: (author.counts_by_year ?? [])
            .slice(0, 30)
            .map(({ year, works_count }) => ({ year, count: works_count })),
          papers: deduplicate(
            verified.flatMap(({ paper }) => {
              const parsed = paperSchema.safeParse(paper);
              return parsed.success ? [parsed.data] : [];
            }),
          ),
          ...authorConnections(verified, id),
          next:
            page.works.length === 20 && page.cursor !== query.cursor
              ? (page.cursor ?? null)
              : null,
        };
      });
    },
  );
}
