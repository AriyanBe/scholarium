import { XMLParser } from "fast-xml-parser";
import { json, request } from "./http.js";
import type {
  FullText,
  ArticleSection,
  NewsItem,
} from "../../shared-types/src/web.js";
type XMLNode = Record<string, any>;
const kids = (nodes: XMLNode[], tag: string): XMLNode[][] =>
  nodes.filter((n) => tag in n).map((n) => n[tag]);
const text = (nodes: XMLNode[]): string =>
  nodes
    .map((n) =>
      Object.entries(n)
        .filter(([key]) => key !== ":@")
        .map(([key, value]) =>
          key === "#text"
            ? String(value)
            : Array.isArray(value)
              ? text(value)
              : "",
        )
        .join(""),
    )
    .join("");
const find = (nodes: XMLNode[], tag: string): XMLNode[][] =>
  nodes.flatMap((n) =>
    Object.entries(n).flatMap(([key, value]) =>
      key === tag ? [value] : Array.isArray(value) ? find(value, tag) : [],
    ),
  );
export function articleSections(xml: string): ArticleSection[] {
  const parsed = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    trimValues: false,
    htmlEntities: true,
    parseTagValue: false,
  }).parse(xml) as XMLNode[];
  const bodies = find(parsed, "body");
  if (!bodies.length) return [];
  const sections: ArticleSection[] = [];
  function visit(nodes: XMLNode[], heading: string) {
    let paragraphs: string[] = [];
    function flush() {
      if (paragraphs.length) {
        sections.push({ heading, paragraphs });
        paragraphs = [];
      }
    }
    for (const node of nodes) {
      if (node.p) paragraphs.push(text(node.p).trim());
      if (node.sec) {
        flush();
        visit(node.sec, text(kids(node.sec, "title")[0] ?? []) || heading);
      }
      if (node["boxed-text"]) {
        flush();
        visit(node["boxed-text"], heading);
      }
    }
    flush();
  }
  visit(bodies[0]!, "Article");
  return sections;
}
export async function fullText(doi: string): Promise<FullText> {
  const lookup = new URL(
    "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
  );
  lookup.search = new URLSearchParams({
    query: `DOI:"${doi}" AND OPEN_ACCESS:Y`,
    format: "json",
    resultType: "core",
    pageSize: "1",
  }).toString();
  const found = await json(lookup);
  const record = found.resultList?.result?.[0];
  if (!record?.pmcid || !/^PMC\d+$/.test(record.pmcid))
    return {
      available: false,
      sections: [],
      reason:
        "No open-access full text found in Europe PMC. Use an authorized source route or import your own PDF.",
    };
  const response = await request(
    new URL(
      `https://www.ebi.ac.uk/europepmc/webservices/rest/${record.pmcid}/fullTextXML`,
    ),
  );
  const xml = await response.text();
  if (xml.length > 8000000)
    throw Error("Article exceeds the supported reader size");
  const sections = articleSections(xml);
  return {
    available: sections.length > 0,
    pmcid: record.pmcid,
    source: `https://europepmc.org/articles/${record.pmcid}`,
    license: record.license ?? "See the source article for license terms",
    sections,
    reason: sections.length
      ? undefined
      : "Structured text unavailable. Open the original article.",
  };
}
export function parseNews(
  xml: string,
  domain = "nih.gov",
  source = "National Institutes of Health",
): NewsItem[] {
  const root = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
  }).parse(xml);
  const items = root.rss?.channel?.item ?? [];
  return (Array.isArray(items) ? items : [items])
    .slice(0, 30)
    .flatMap((item: any) => {
      try {
        const url = new URL(item.link);
        if (
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          (!url.hostname.endsWith("." + domain) && url.hostname !== domain)
        )
          return [];
        const title = String(item.title ?? "")
          .replace(/<[^>]+>/g, "")
          .trim();
        if (!title) return [];
        return [
          {
            id: url.href,
            title,
            url: url.href,
            published:
              item.pubDate && !Number.isNaN(Date.parse(item.pubDate))
                ? new Date(item.pubDate).toISOString()
                : null,
            source,
          },
        ];
      } catch {
        return [];
      }
    });
}
export async function scienceNews(): Promise<{
  items: NewsItem[];
  warnings: string[];
}> {
  const feeds = [
    {
      url: "https://www.nih.gov/news-releases/feed.xml",
      domain: "nih.gov",
      name: "National Institutes of Health",
    },
    {
      url: "https://www.nsf.gov/rss/rss_www_news.xml",
      domain: "nsf.gov",
      name: "National Science Foundation",
    },
  ];
  const results = await Promise.allSettled(
    feeds.map(async (feed) => {
      const items = parseNews(
        await (await request(new URL(feed.url))).text(),
        feed.domain,
        feed.name,
      );
      if (!items.length) throw Error("Empty feed");
      return items;
    }),
  );
  return {
    items: results
      .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
      .sort((a, b) => (b.published ?? "").localeCompare(a.published ?? "")),
    warnings: results.flatMap((r, i) =>
      r.status === "rejected"
        ? [`${feeds[i]!.name} feed is temporarily unavailable.`]
        : [],
    ),
  };
}
