import { createHash } from "node:crypto";
import { Cite, type CSL, type CSLName } from "@citation-js/core";
import "@citation-js/plugin-bibtex";
import "@citation-js/plugin-ris";
import "@citation-js/plugin-csl";
import { z } from "zod";
import {
  deduplicate,
  normalizeDOI,
  normalizePMID,
  paperSchema,
  type Paper,
} from "../../../packages/shared-types/src/index.js";
import {
  canonicalPaperId,
  safeExternalURL,
} from "../../../packages/shared-types/src/web.js";

const manualSchema = z.object({
  title: z.string().trim().min(1).max(1000),
  authors: z.array(z.string().trim().min(1).max(200)).max(80),
  journal: z.string().trim().max(500).default(""),
  year: z.number().int().min(1400).max(2200).nullable(),
  doi: z.string().max(300).nullish(),
  pmid: z.string().max(12).nullish(),
  pmcid: z.string().max(16).nullish(),
  url: z.string().max(2048).nullish(),
});
export const citationImportInput = z.discriminatedUnion("format", [
  z.object({ format: z.literal("manual"), record: manualSchema }),
  z.object({
    format: z.enum(["bibtex", "ris"]),
    source: z.string().trim().min(1).max(64000),
  }),
]);
export const bibliographyInput = z.object({
  style: z.enum(["apa", "vancouver"]),
  papers: z
    .array(
      paperSchema.pick({
        id: true,
        title: true,
        authors: true,
        published: true,
        doi: true,
        pmid: true,
        journal: true,
        kind: true,
      }),
    )
    .min(1)
    .max(100),
});

function referencePaper(input: z.infer<typeof manualSchema>): Paper {
  const doi = normalizeDOI(input.doi);
  const pmid = normalizePMID(input.pmid);
  const pmcid = input.pmcid?.toUpperCase();
  const url = safeExternalURL(input.url);
  if (
    (input.doi && !doi) ||
    (input.pmid && !pmid) ||
    (pmcid && !/^PMC\d{1,12}$/.test(pmcid)) ||
    (input.url && !url)
  )
    throw Error("Check the DOI, PMID, PMCID and HTTPS URL.");
  const identity = [input.title, input.authors, input.journal, input.year];
  const hash = createHash("sha256")
    .update(JSON.stringify(identity))
    .digest("hex");
  const retrievedAt = new Date().toISOString();
  const sources: Paper["sources"] = [];
  if (pmcid)
    sources.push({
      provider: "pmc",
      id: pmcid,
      url: "https://pmc.ncbi.nlm.nih.gov/articles/" + pmcid + "/",
      retrievedAt,
    });
  if (url) sources.push({ provider: "reference", id: hash, url, retrievedAt });
  const paper = paperSchema.parse({
    id: pmcid ? "pmcid:" + pmcid : "reference:" + hash,
    title: input.title,
    authors: input.authors,
    journal: input.journal,
    published: input.year?.toString() ?? null,
    doi,
    pmid,
    sources,
    kind: "other",
    openAccess: false,
  });
  return { ...paper, id: canonicalPaperId(paper) };
}

function nameDisplay(name: CSLName) {
  return (
    name.literal ||
    [name.given, name["non-dropping-particle"], name.family, name.suffix]
      .filter(Boolean)
      .join(" ")
  );
}
export function parseCitations(input: z.infer<typeof citationImportInput>) {
  if (input.format === "manual")
    return { papers: [referencePaper(input.record)], skipped: 0 };
  // Restrict parsing to local text inputs, with no plugin that retrieves identifiers over HTTP.
  if (
    input.format === "bibtex" &&
    /@\s*(string|preamble)\b/i.test(input.source)
  )
    throw Error("Expand BibTeX macros and preambles before importing.");
  const entries = new Cite(input.source, {
    forceType: input.format === "bibtex" ? "@bibtex/text" : "@ris/file",
    generateGraph: false,
    maxChainLength: 8,
    strict: true,
    target: "@csl/list+object",
  }).data;
  if (!entries.length || entries.length > 100)
    throw Error("Choose a file containing 1 to 100 references.");
  const papers: Paper[] = [];
  let skipped = 0;
  for (const entry of entries) {
    const year = Number(entry.issued?.["date-parts"]?.[0]?.[0]);
    const parsed = manualSchema.safeParse({
      title: entry.title?.slice(0, 1000) || "",
      authors: (entry.author ?? [])
        .slice(0, 80)
        .map((name) => nameDisplay(name).slice(0, 200))
        .filter(Boolean),
      journal: entry["container-title"]?.slice(0, 500),
      doi: normalizeDOI(entry.DOI)?.slice(0, 300),
      pmid: normalizePMID(entry.PMID)?.slice(0, 12),
      pmcid:
        typeof entry.PMCID === "string" && /^PMC\d{1,12}$/i.test(entry.PMCID)
          ? entry.PMCID
          : null,
      url: safeExternalURL(entry.URL)?.slice(0, 2048),
      year:
        Number.isInteger(year) && year >= 1400 && year <= 2200 ? year : null,
    });
    if (parsed.success) papers.push(referencePaper(parsed.data));
    else skipped += 1;
  }
  const unique = deduplicate(papers);
  return { papers: unique, skipped: skipped + papers.length - unique.length };
}

export function formatBibliography({
  style,
  papers,
}: z.infer<typeof bibliographyInput>) {
  const entries: CSL[] = papers.map((paper, index) => {
    const year = Number(paper.published?.slice(0, 4));
    return {
      id: index + 1,
      type: paper.kind === "preprint" ? "manuscript" : "article-journal",
      title: paper.title,
      author: paper.authors.map((name) => {
        const words = name.trim().split(/\s+/);
        return words.length < 2
          ? { literal: name }
          : { family: words.pop(), given: words.join(" ") };
      }),
      "container-title": paper.journal,
      DOI: paper.doi ?? undefined,
      issued: year > 0 ? { "date-parts": [[year]] } : undefined,
    };
  });
  return new Cite(entries).format("bibliography", {
    format: "text",
    template: style,
    lang: "en-US",
  }) as string;
}
