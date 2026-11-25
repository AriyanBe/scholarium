import { XMLParser } from "fast-xml-parser";
import {
  normalizeDOI,
  normalizePMID,
  type Paper,
} from "../../shared-types/src/index.js";
type Node = Record<string, any>;
const children = (nodes: Node[], tag: string): Node[][] =>
  nodes.filter((n) => tag in n).map((n) => n[tag] as Node[]);
const child = (nodes: Node[], tag: string): Node[] =>
  children(nodes, tag)[0] ?? [];
const text = (nodes: Node[]): string =>
  nodes
    .map((n) =>
      Object.entries(n)
        .filter(([k]) => k !== ":@")
        .map(([k, v]) =>
          k === "#text" ? String(v) : Array.isArray(v) ? text(v) : "",
        )
        .join(""),
    )
    .join("");
const value = (nodes: Node[], tag: string) => text(child(nodes, tag)).trim();
export function parsePubMed(xml: string): Paper[] {
  const tree = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    parseTagValue: false,
    trimValues: false,
    htmlEntities: true,
  }).parse(xml) as Node[];
  return children(child(tree, "PubmedArticleSet"), "PubmedArticle")
    .map((record): Paper => {
      const citation = child(record, "MedlineCitation"),
        article = child(citation, "Article"),
        journal = child(article, "Journal");
      const identifiers = child(child(record, "PubmedData"), "ArticleIdList");
      const identifier = (kind: string) =>
        text(
          identifiers.find((n) => n[":@"]?.["@_IdType"] === kind)?.ArticleId ??
            [],
        ).trim();
      const pmid = normalizePMID(value(citation, "PMID"));
      const doi = normalizeDOI(
        identifier("doi") ||
          text(
            article.find(
              (n) =>
                n[":@"]?.["@_EIdType"] === "doi" &&
                n[":@"]?.["@_ValidYN"] !== "N",
            )?.ELocationID ?? [],
          ).trim(),
      );
      const pmc = identifier("pmc").toUpperCase();
      const pmcid = /^PMC\d+$/.test(pmc) ? pmc : undefined;
      const pubDate = child(child(journal, "JournalIssue"), "PubDate");
      const year =
        value(pubDate, "Year") ||
        value(pubDate, "MedlineDate").match(/^\d{4}/)?.[0];
      const monthRaw = value(pubDate, "Month");
      const month =
        Number(monthRaw) ||
        [
          "Jan",
          "Feb",
          "Mar",
          "Apr",
          "May",
          "Jun",
          "Jul",
          "Aug",
          "Sep",
          "Oct",
          "Nov",
          "Dec",
        ].indexOf(monthRaw.slice(0, 3)) + 1;
      const day = Number(value(pubDate, "Day"));
      const published = year
        ? year +
          (month >= 1 && month <= 12
            ? "-" +
              String(month).padStart(2, "0") +
              (day >= 1 && day <= 31 ? "-" + String(day).padStart(2, "0") : "")
            : "")
        : null;
      const types = children(
        child(article, "PublicationTypeList"),
        "PublicationType",
      ).map(text);
      return {
        id: `pubmed:${pmid}`,
        title: value(article, "ArticleTitle"),
        authors: children(child(article, "AuthorList"), "Author")
          .map(
            (a) =>
              value(a, "CollectiveName") ||
              [value(a, "ForeName"), value(a, "LastName")]
                .filter(Boolean)
                .join(" "),
          )
          .filter(Boolean),
        abstract: children(child(article, "Abstract"), "AbstractText")
          .map(text)
          .join("\n\n"),
        journal: value(journal, "Title"),
        published,
        doi,
        pmid,
        ...(pmcid ? { pmcid } : {}),
        kind: types.includes("Preprint")
          ? "preprint"
          : (types.includes("Review") || types.includes("Systematic Review"))
            ? "review"
            : "article",
        openAccess: false,
        retracted: types.includes("Retracted Publication"),
        citations: null,
        sources: [
          {
            provider: "pubmed",
            id: pmid ?? "",
            url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
            retrievedAt: new Date().toISOString(),
          },
        ],
        access: [
          ...(doi
            ? [
                {
                  url: `https://doi.org/${doi}`,
                  kind: "publisher" as const,
                  license: null,
                },
              ]
            : []),
          ...(pmcid
            ? [
                {
                  url: `https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/`,
                  kind: "repository" as const,
                  license: null,
                },
              ]
            : []),
        ],
      };
    })
    .filter((p) => p.pmid && p.title);
}
