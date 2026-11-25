import { z } from "zod";
export const paperSchema = z.object({
  id: z.string().min(1).max(300),
  title: z.string().min(1).max(10000),
  authors: z.array(z.string().max(500)).max(1000),
  abstract: z.string().max(100000).default(""),
  journal: z.string().default(""),
  published: z.string().nullable(),
  doi: z.string().nullable(),
  pmid: z.string().nullable(),
  pmcid: z
    .string()
    .regex(/^PMC\d+$/)
    .nullable()
    .optional(),
  kind: z.enum(["article", "review", "preprint", "book", "book chapter", "other"]),
  openAccess: z.boolean(),
  retracted: z.boolean().default(false),
  citations: z.number().nonnegative().nullable().default(null),
  sources: z.array(
    z.object({
      provider: z.string(),
      id: z.string(),
      url: z.url(),
      retrievedAt: z.string(),
    }),
  ),
  access: z
    .array(
      z.object({
        url: z.url(),
        kind: z.enum(["publisher", "open-access", "repository"]),
        license: z.string().nullable(),
      }),
    )
    .default([]),
});
export type Paper = z.infer<typeof paperSchema>;
export interface SearchOptions {
  query: string;
  yearFrom?: number;
  openAccess?: boolean;
  limit?: number;
  cursor?: string;
  authorIds?: string[];
  sourceIds?: string[];
  publishedFrom?: string;
  publishedTo?: string;
  discipline?: string;
  articleKind?: "article" | "review" | "preprint";
  semantic?: boolean;
  sort?: "publication_date:desc" | "cited_by_count:desc";
  cites?: string;
  workIds?: string[];
}
export interface SearchPage {
  papers: Paper[];
  cursor?: string;
}
export interface SourceAdapter {
  name: string;
  search(options: SearchOptions): Promise<SearchPage>;
}
export interface Preferences {
  interests: string[];
  journals: string[];
  behavioral: boolean;
  followed?: (paper: Paper) => { author: boolean; journal: boolean };
}
export function normalizeDOI(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const doi = value
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .toLowerCase();
  return /^10\.\d{4,9}\/\S+$/.test(doi) ? doi : null;
}
export function normalizePMID(value: unknown): string | null {
  const s = String(value ?? "").trim();
  return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : null;
}
export function deduplicate(records: Paper[]): Paper[] {
  const groups: Paper[][] = [];
  for (const p of records) {
    const matches = groups.filter((g) =>
      g.some(
        (a) =>
          (p.doi && p.doi === a.doi) ||
          (p.pmid && p.pmid === a.pmid) ||
          p.id === a.id,
      ),
    );
    if (!matches.length) groups.push([p]);
    else {
      const target = matches[0]!;
      target.push(p);
      for (const g of matches.slice(1)) {
        target.push(...g);
        groups.splice(groups.indexOf(g), 1);
      }
    }
  }
  return groups.map((g) => {
    const p = { ...g[0]! };
    p.sources = [
      ...new Map(
        g
          .flatMap((x) => x.sources)
          .map((item) => [
            JSON.stringify([item.provider, item.id, item.url]),
            item,
          ]),
      ).values(),
    ];
    p.access = [
      ...new Map(
        g
          .flatMap((x) => x.access)
          .map((item) => [
            JSON.stringify([item.url, item.kind, item.license]),
            item,
          ]),
      ).values(),
    ];
    p.retracted = g.some((x) => x.retracted);
    p.openAccess = g.some((x) => x.openAccess);
    p.kind = g.find(x => ["review", "book", "book chapter", "preprint"].includes(x.kind))?.kind ?? g.find(x => x.kind !== "other")?.kind ?? "other";
    p.abstract = g.find((x) => x.abstract)?.abstract ?? "";
    p.doi = g.find((x) => x.doi)?.doi ?? null;
    p.pmid = g.find((x) => x.pmid)?.pmid ?? null;
    const pmcid = g.find((x) => x.pmcid)?.pmcid;
    if (pmcid) p.pmcid = pmcid;
    p.citations =
      g.find((x) => typeof x.citations === "number")?.citations ?? null;
    return p;
  });
}
export function rank(papers: Paper[], prefs: Preferences, now = Date.now()) {
  const normalized = (s: string) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const interests = new Map<string, string>();
  for (const interest of prefs.interests) {
    const term = normalized(interest);
    if (term && !interests.has(term)) interests.set(term, interest);
  }
  return papers
    .map((p) => {
      let score = 0;
      const reasons: string[] = [];
      const text = " " + normalized(p.title + " " + p.abstract) + " ";
      const followed = prefs.followed?.(p);
      for (const [term, interest] of interests)
        if (text.includes(" " + term + " ")) {
          score += 4;
          reasons.push(`Matches ${interest}`);
        }
      if (
        followed?.journal ||
        (p.journal &&
          prefs.journals.some((j) => normalized(j) === normalized(p.journal)))
      ) {
        score += 8;
        reasons.push("From a followed journal");
      }
      if (followed?.author) {
        score += 8;
        reasons.push("Published by an author you follow");
      }
      const personalized = score > 0;
      const days = p.published
        ? (now - Date.parse(p.published)) / 86400000
        : Infinity;
      if (p.published?.length === 10 && days >= 0 && days <= 30) {
        score += 2;
        reasons.push("Published in the last 30 days");
      }
      return { ...p, score, reasons, personalized };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
export function citation(p: Paper, format: "ris" | "bibtex"): string {
  const clean = (s: string) => s.replace(/[\r\n]/g, " ").replace(/[{}\\]/g, "");
  const year = p.published?.slice(0, 4) ?? "";
  if (format === "ris")
    return [
      "TY  - JOUR",
      `TI  - ${clean(p.title)}`,
      ...p.authors.map((a) => `AU  - ${clean(a)}`),
      `JO  - ${clean(p.journal)}`,
      `PY  - ${year}`,
      p.doi ? `DO  - ${p.doi}` : "",
      "ER  -",
    ]
      .filter(Boolean)
      .join("\n");
  // Existing LaTeX documents use these generated entry keys across exports.
  return `@article{researcher${(p.doi ?? p.id).replace(/[^a-z0-9]/gi, "")},\n  title = {${clean(p.title)}},\n  author = {${p.authors.map(clean).join(" and ")}},\n  journal = {${clean(p.journal)}},\n  year = {${year}},\n  doi = {${clean(p.doi ?? "")}}\n}`;
}
