import { parsePubMed } from "./pubmed.js";
import {
  normalizeDOI,
  normalizePMID,
  type Paper,
  type SourceAdapter,
  type SearchOptions,
} from "../../shared-types/src/index.js";
import { json, request } from "./http.js";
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
export class Crossref implements SourceAdapter {
  name = "crossref";
  async search(o: SearchOptions) {
    const u = new URL("https://api.crossref.org/works");
    u.searchParams.set("query", o.query);
    u.searchParams.set("sort", "score");
    u.searchParams.set("order", "desc");
    u.searchParams.set("rows", String(o.limit ?? 20));
    if (process.env.CONTACT_EMAIL)
      u.searchParams.set("mailto", process.env.CONTACT_EMAIL);
    if (o.yearFrom)
      u.searchParams.set("filter", `from-pub-date:${o.yearFrom}-01-01`);
    u.searchParams.set("cursor", o.cursor ?? "*");
    const data = await json(u);
    return {
      cursor: data.message["next-cursor"] as string | undefined,
      papers: data.message.items.map((x: any): Paper => ({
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
        kind: x.type === "posted-content" ? "preprint" : "article",
        openAccess: false,
        retracted: (x["update-to"] ?? []).some(
          (v: any) => v.type === "retraction",
        ),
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
    const u = new URL("https://api.openalex.org/works");
    if (o.query) u.searchParams.set("search", o.query);
    u.searchParams.set("per-page", String(o.limit ?? 20));
    u.searchParams.set("cursor", o.cursor ?? "*");
    if (process.env.OPENALEX_API_KEY)
      u.searchParams.set("api_key", process.env.OPENALEX_API_KEY);
    const filters = [];
    if (o.authorIds?.length)
      filters.push(`authorships.author.id:${o.authorIds.join("|")}`);
    if (o.sourceIds?.length)
      filters.push(`primary_location.source.id:${o.sourceIds.join("|")}`);
    if (o.authorIds?.length || o.sourceIds?.length)
      u.searchParams.set("sort", "publication_date:desc");
    if (o.yearFrom) filters.push(`from_publication_date:${o.yearFrom}-01-01`);
    if (o.openAccess) filters.push("is_oa:true");
    if (filters.length) u.searchParams.set("filter", filters.join(","));
    const data = await json(u);
    return {
      cursor: data.meta?.next_cursor as string | undefined,
      papers: data.results.map((x: any): Paper => {
        const words: string[] = [];
        for (const [word, positions] of Object.entries(
          x.abstract_inverted_index ?? {},
        ))
          for (const pos of positions as number[])
            if (pos < 50000) words[pos] = word;
        return {
          id: x.id,
          title: x.title ?? "Untitled record",
          authors: (x.authorships ?? []).map((a: any) => a.author.display_name),
          abstract: words.join(" "),
          journal: x.primary_location?.source?.display_name ?? "",
          published: x.publication_date ?? null,
          doi: normalizeDOI(x.doi),
          pmid: normalizePMID(x.ids?.pmid?.split("/").filter(Boolean).pop()),
          kind:
            x.type === "preprint"
              ? "preprint"
              : x.type === "review"
                ? "review"
                : "article",
          openAccess: !!x.open_access?.is_oa,
          retracted: !!x.is_retracted,
          citations: x.cited_by_count ?? null,
          sources: source(this.name, x.id, x.id),
          access: (x.locations ?? [])
            .filter((l: any) => l.is_oa && (l.pdf_url || l.landing_page_url))
            .map((l: any) => ({
              url: l.pdf_url || l.landing_page_url,
              kind: "open-access",
              license: l.license ?? null,
            })),
        };
      }),
    };
  }
}
export class PubMed implements SourceAdapter {
  name = "pubmed";
  async search(o: SearchOptions) {
    const base = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
    const u = new URL(base + "esearch.fcgi");
    u.search = new URLSearchParams({
      db: "pubmed",
      term: o.query + (o.yearFrom ? ` AND ${o.yearFrom}:3000[dp]` : ""),
      retmode: "json",
      retmax: String(o.limit ?? 20),
      retstart: o.cursor ?? "0",
      tool: "Researcher",
    }).toString();
    if (process.env.NCBI_API_KEY)
      u.searchParams.set("api_key", process.env.NCBI_API_KEY);
    if (process.env.CONTACT_EMAIL)
      u.searchParams.set("email", process.env.CONTACT_EMAIL);
    const result = await json(u);
    const ids = result.esearchresult?.idlist ?? [];
    if (!ids.length) return { papers: [] };
    const f = new URL(base + "efetch.fcgi");
    f.search = new URLSearchParams({
      db: "pubmed",
      id: ids.join(","),
      retmode: "xml",
      tool: "Researcher",
    }).toString();
    if (process.env.NCBI_API_KEY)
      f.searchParams.set("api_key", process.env.NCBI_API_KEY);
    const xml = await (await request(f)).text();
    return {
      cursor:
        Number(o.cursor ?? 0) + ids.length < Number(result.esearchresult.count)
          ? String(Number(o.cursor ?? 0) + ids.length)
          : undefined,
      papers: parsePubMed(xml),
    };
  }
}
export const adapters: SourceAdapter[] = [
  new PubMed(),
  new OpenAlex(),
  new Crossref(),
];
