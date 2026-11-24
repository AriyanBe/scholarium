import { XMLParser } from "fast-xml-parser";
import { json, request } from "./http.js";
import { normalizeDOI } from "../../shared-types/src/index.js";
import { safeExternalURL } from "../../shared-types/src/web.js";
import type {
  FullText,
  ArticleSection,
  ArticleCitation,
  ArticleReference,
  ArticleMaterial,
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
const attributes = (node: XMLNode) => node[":@"] ?? {};
const field = (nodes: XMLNode[], tag: string) =>
  text(find(nodes, tag)[0] ?? []).trim();
function elements(nodes: XMLNode[], tags: string[]): XMLNode[] {
  return nodes.flatMap((node) =>
    Object.entries(node).flatMap(([tag, children]) =>
      Array.isArray(children)
        ? tags.includes(tag)
          ? [node]
          : elements(children, tags)
        : [],
    ),
  );
}
export function structuredArticle(xml: string) {
  const parsed = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    trimValues: false,
    htmlEntities: true,
    parseTagValue: false,
  }).parse(xml) as XMLNode[];
  const bodies = find(parsed, "body");
  const sections: ArticleSection[] = [];
  const references: ArticleReference[] = [];
  const materials: ArticleMaterial[] = [];
  const seen = new Set<string>();
  for (const node of elements(find(parsed, "back").flat(), ["ref"]).slice(
    0,
    600,
  )) {
    const id = String(attributes(node)["@_id"] ?? "");
    if (!id || id.length > 120 || seen.has(id)) continue;
    seen.add(id);
    const ref = node.ref;
    const ids = elements(ref, ["pub-id"]);
    const identifier = (type: string) =>
      text(
        ids.find((item) => attributes(item)["@_pub-id-type"] === type)?.[
          "pub-id"
        ] ?? [],
      ).trim();
    const pmid = identifier("pmid");
    references.push({
      id,
      title: field(ref, "article-title") || field(ref, "chapter-title"),
      authors: elements(ref, ["name", "string-name", "collab"])
        .slice(0, 30)
        .map((item) => {
          if (item.collab) return text(item.collab).trim();
          const name = item.name ?? item["string-name"];
          return (
            [field(name, "given-names"), field(name, "surname")]
              .filter(Boolean)
              .join(" ") || text(name).trim()
          );
        })
        .filter(Boolean),
      journal: field(ref, "source"),
      year: field(ref, "year"),
      doi: normalizeDOI(identifier("doi")),
      pmid: /^\d{1,12}$/.test(pmid) ? pmid : null,
      original: text(ref).trim().replace(/\s+/g, " ").slice(0, 2500),
    });
  }
  const visitedMaterials = new Set<XMLNode>();
  const materialTags = ["fig", "table-wrap", "supplementary-material"];
  function collectMaterial(node: XMLNode, section: number | null) {
    if (materials.length >= 160 || visitedMaterials.has(node)) return;
    visitedMaterials.add(node);
    const tag = materialTags.find((name) => node[name]);
    if (!tag) return;
    const children = node[tag];
    const kind =
      tag === "fig" ? "figure" : tag === "table-wrap" ? "table" : "supplement";
    const url =
      [node, ...elements(children, ["graphic", "media", "ext-link"])]
        .map((item) => safeExternalURL(attributes(item)["@_xlink:href"]))
        .find(Boolean) ?? null;
    const rows =
      kind === "table"
        ? find(children, "tr")
            .slice(0, 40)
            .map((row) =>
              elements(row, ["th", "td"])
                .slice(0, 16)
                .map((cell) => ({
                  text: text(cell.th ?? cell.td)
                    .trim()
                    .slice(0, 500),
                  heading: Boolean(cell.th),
                })),
            )
            .filter((row) => row.length > 0)
        : [];
    materials.push({
      kind,
      label:
        field(children, "label") ||
        (kind === "figure"
          ? "Figure"
          : kind === "table"
            ? "Table"
            : "Supplementary material"),
      caption: field(children, "caption").slice(0, 5000),
      section,
      url,
      ...(rows.length ? { rows } : {}),
    });
  }
  function visit(nodes: XMLNode[], heading: string) {
    let paragraphs: string[] = [];
    let citations: ArticleCitation[] = [];
    let pendingMaterials: XMLNode[] = [];
    function flush() {
      if (paragraphs.length) {
        for (const node of pendingMaterials)
          collectMaterial(node, sections.length);
        sections.push(
          citations.length
            ? { heading, paragraphs, citations }
            : { heading, paragraphs },
        );
        paragraphs = [];
        citations = [];
        pendingMaterials = [];
      } else {
        for (const node of pendingMaterials) collectMaterial(node, null);
        pendingMaterials = [];
      }
    }
    for (const node of nodes) {
      if (node.p) {
        let value = "";
        const markers: ArticleCitation[] = [];
        function walk(parts: XMLNode[]) {
          for (const part of parts) {
            for (const [tag, children] of Object.entries(part)) {
              if (tag === "#text") value += String(children);
              if (!Array.isArray(children)) continue;
              const attrs = attributes(part);
              if (tag === "xref" && attrs["@_ref-type"] === "bibr") {
                const start = value.length;
                value += text(children);
                const refs = String(attrs["@_rid"] ?? "")
                  .trim()
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 20);
                if (refs.length && value.length > start && markers.length < 100)
                  markers.push({
                    paragraph: paragraphs.length,
                    start,
                    end: value.length,
                    refs,
                  });
              } else walk(children);
            }
          }
        }
        walk(node.p);
        const leading = value.length - value.trimStart().length;
        const paragraph = value.trim();
        paragraphs.push(paragraph);
        for (const marker of markers) {
          const start = Math.max(0, marker.start - leading);
          const end = Math.min(paragraph.length, marker.end - leading);
          if (start < end) citations.push({ ...marker, start, end });
        }
        pendingMaterials.push(...elements(node.p, materialTags));
      }
      if (materialTags.some((tag) => node[tag])) pendingMaterials.push(node);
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
  if (bodies.length) visit(bodies[0]!, "Article");
  for (const node of elements(parsed, materialTags))
    collectMaterial(node, null);
  return { sections, references, materials };
}
export function articleSections(xml: string): ArticleSection[] {
  return structuredArticle(xml).sections;
}
async function europeFullText(doi: string): Promise<FullText> {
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
  if (!Array.isArray(found.resultList?.result))
    throw Error("Invalid Europe PMC search response");
  const record = found.resultList.result.find(
    (item: { doi?: string; isOpenAccess?: string }) =>
      normalizeDOI(item.doi) === doi && item.isOpenAccess === "Y",
  );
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
  return readArticle(
    response,
    record.pmcid,
    record.license,
    `https://europepmc.org/articles/${record.pmcid}`,
  );
}

async function readArticle(
  response: Response,
  pmcid: string,
  license: string | undefined,
  source: string,
): Promise<FullText> {
  const stream = response.body;
  if (!stream) throw Error("Article data unavailable");
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let xml = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 8_000_000) {
        await reader.cancel();
        throw Error("Article exceeds the supported reader size");
      }
      xml += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  const article = structuredArticle(xml + decoder.decode());
  return {
    available: article.sections.length > 0,
    pmcid,
    source,
    license: license ?? "See the source article for license terms",
    ...article,
    reason: article.sections.length
      ? undefined
      : "Structured text unavailable. Open the original article.",
  };
}
async function archiveFullText(doi: string): Promise<FullText | null> {
  const lookup = new URL(
    "https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/",
  );
  lookup.search = new URLSearchParams({
    ids: doi,
    idtype: "doi",
    versions: "yes",
    format: "json",
    tool: "Scholarium",
  }).toString();
  if (process.env.CONTACT_EMAIL)
    lookup.searchParams.set("email", process.env.CONTACT_EMAIL);
  const response = await json(lookup);
  const record = response.records?.find(
    (r: { doi?: string }) => normalizeDOI(r.doi) === doi,
  );
  if (response.status !== "ok" || !record)
    throw Error("Invalid PMC identifier response");
  if (
    record.status === "error" &&
    record.errmsg === "Identifier not found in PMC"
  )
    return null;
  const version = record.versions?.find(
    (v: { current?: boolean }) => v.current === true,
  )?.pmcid;
  if (
    typeof version !== "string" ||
    !/^PMC\d+\.\d+$/.test(version) ||
    version.split(".")[0] !== record.pmcid
  )
    throw Error("PMC version unavailable");
  const bucket = "https://pmc-oa-opendata.s3.amazonaws.com";
  const metadata = await json(new URL(`${bucket}/metadata/${version}.json`));
  if (metadata.pmcid !== record.pmcid || normalizeDOI(metadata.doi) !== doi)
    throw Error("PMC record mismatch");
  if (
    metadata.is_pmc_openaccess !== true ||
    !/^(CC BY(?:[- ](?:SA|ND))?|CC0)$/i.test(metadata.license_code)
  )
    return null;
  const path = `/${version}/${version}.xml`;
  if (metadata.xml_url?.split("?")[0] !== "s3://pmc-oa-opendata" + path)
    return null;
  return readArticle(
    await request(new URL(bucket + path), { redirect: "error" }),
    record.pmcid,
    metadata.license_code,
    `https://pmc.ncbi.nlm.nih.gov/articles/${record.pmcid}/`,
  );
}

export async function fullText(doi: string): Promise<FullText> {
  let archiveChecked = false;
  try {
    const article = await archiveFullText(doi);
    if (article?.available) return article;
    archiveChecked = true;
  } catch {
    /* Europe PMC can serve JATS independently of PMC Cloud. */
  }
  try {
    return await europeFullText(doi);
  } catch (error) {
    if (!archiveChecked) throw error;
    return {
      available: false,
      partial: true,
      sections: [],
      reason:
        "PMC has no supported open copy. Europe PMC could not be checked. Try the publisher or institutional access.",
    };
  }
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
