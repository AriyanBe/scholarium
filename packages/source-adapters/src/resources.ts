import { z } from "zod";
import { normalizeDOI } from "../../shared-types/src/index.js";
import {
  safeExternalURL,
  type PaperResource,
} from "../../shared-types/src/web.js";
import { request } from "./http.js";

const crossrefTypes: Record<string, string> = {
  "is-supplemented-by": "Supplement",
  "is-supplement-to": "Related work",
  "has-preprint": "Preprint",
  "is-preprint-of": "Published version",
  "has-version": "Version",
  "is-version-of": "Version",
  "is-variant-form-of": "Version",
  "has-part": "Related resource",
};
const dataCiteTypes = new Set([
  "IsSupplementTo",
  "IsSupplementedBy",
  "IsPartOf",
  "HasPart",
  "HasVersion",
  "IsVersionOf",
  "IsNewVersionOf",
  "IsPreviousVersionOf",
]);
const crossref = z.object({
  message: z.object({
    relation: z.record(z.string(), z.unknown()).optional(),
    "clinical-trial-number": z.unknown().optional(),
  }),
});
const relationEntry = z.object({
  id: z.string().max(2048),
  "id-type": z.string(),
});
const dataCite = z.object({ data: z.array(z.unknown()) });
const dataCiteEntry = z.object({
  attributes: z.object({
    doi: z.string().max(300),
    url: z.string().max(2048).optional(),
    titles: z.array(z.object({ title: z.string() })).optional(),
    types: z.object({ resourceTypeGeneral: z.string().optional() }).optional(),
    relatedIdentifiers: z.array(
      z.object({
        relatedIdentifier: z.string(),
        relatedIdentifierType: z.string(),
        relationType: z.string(),
      }),
    ),
    rightsList: z
      .array(
        z.object({
          rightsIdentifier: z.string().optional(),
          rights: z.string().optional(),
        }),
      )
      .optional(),
  }),
  relationships: z
    .object({
      client: z.object({ data: z.object({ id: z.string() }) }).optional(),
    })
    .optional(),
});
const doiHref = (doi: string) =>
  "https://doi.org/" + doi.split("/").map(encodeURIComponent).join("/");

export function resourceLinks(
  doi: string,
  crossrefPayload: unknown,
  datacitePayload: unknown,
) {
  const crossrefRecord = crossref.safeParse(crossrefPayload);
  const dataCiteRecords = dataCite.safeParse(datacitePayload);
  const results = new Map<string, PaperResource>();
  if (crossrefRecord.success) {
    for (const [relationship, type] of Object.entries(crossrefTypes)) {
      const items = crossrefRecord.data.message.relation?.[relationship];
      if (!Array.isArray(items)) continue;
      for (const item of items.slice(0, 30)) {
        const parsed = relationEntry.safeParse(item);
        if (!parsed.success) continue;
        const raw = parsed.data.id;
        const relatedDOI =
          parsed.data["id-type"] === "doi" ? normalizeDOI(raw) : null;
        const url = relatedDOI
          ? doiHref(relatedDOI)
          : parsed.data["id-type"] === "uri"
            ? safeExternalURL(raw)
            : null;
        if (!url || relatedDOI === doi) continue;
        const identifier = relatedDOI ?? url;
        const repository = new URL(url).hostname;
        const resource = {
          type:
            repository === "github.com" || repository === "gitlab.com"
              ? "Code"
              : type,
          title: identifier,
          identifier,
          url,
          provider: "Crossref" as const,
          repository: relatedDOI ? null : repository,
          license: null,
          relationship,
        };
        if (!results.has(identifier)) results.set(identifier, resource);
      }
    }
    const trials = crossrefRecord.data.message["clinical-trial-number"];
    if (Array.isArray(trials))
      for (const trial of trials.slice(0, 20)) {
        const identifier = trial?.["clinical-trial-number"];
        if (typeof identifier !== "string" || !/^NCT\d{8}$/.test(identifier))
          continue;
        results.set(identifier, {
          type: "Registered study",
          title: identifier,
          identifier,
          url: "https://clinicaltrials.gov/study/" + identifier,
          provider: "Crossref",
          repository: "ClinicalTrials.gov",
          license: null,
          relationship: "Clinical trial identifier deposited with the article",
        });
      }
  }
  if (dataCiteRecords.success)
    for (const item of dataCiteRecords.data.data.slice(0, 25)) {
      const record = dataCiteEntry.safeParse(item);
      if (!record.success) continue;
      const attrs = record.data.attributes;
      const identifier = normalizeDOI(attrs.doi);
      const relation = attrs.relatedIdentifiers.find(
        (value) =>
          value.relatedIdentifierType === "DOI" &&
          normalizeDOI(value.relatedIdentifier) === doi &&
          dataCiteTypes.has(value.relationType),
      );
      if (!identifier || identifier === doi || !relation) continue;
      const old = results.get(identifier);
      const url = safeExternalURL(attrs.url) ?? doiHref(identifier);
      results.set(identifier, {
        type:
          attrs.types?.resourceTypeGeneral?.slice(0, 100) ||
          old?.type ||
          "Related resource",
        title: attrs.titles?.[0]?.title.slice(0, 500) || identifier,
        identifier,
        url,
        provider: "DataCite",
        repository:
          record.data.relationships?.client?.data.id.slice(0, 200) ??
          (attrs.url ? new URL(url).hostname : null),
        license:
          (
            attrs.rightsList?.[0]?.rightsIdentifier ||
            attrs.rightsList?.[0]?.rights
          )?.slice(0, 200) ?? null,
        relationship: relation.relationType,
      });
    }
  return {
    resources: [...results.values()].slice(0, 80),
    warnings: [
      ...(!crossrefRecord.success && crossrefPayload !== null
        ? ["Crossref relationships are temporarily unavailable."]
        : []),
      ...(!dataCiteRecords.success
        ? ["DataCite relationships are temporarily unavailable."]
        : []),
    ],
  };
}

export async function paperResources(doi: string) {
  const crossrefURL = new URL(
    "https://api.crossref.org/works/" + encodeURIComponent(doi),
  );
  if (process.env.CONTACT_EMAIL)
    crossrefURL.searchParams.set("mailto", process.env.CONTACT_EMAIL);
  const dataCiteURL = new URL("https://api.datacite.org/dois");
  dataCiteURL.search = new URLSearchParams({
    query: `relatedIdentifiers.relatedIdentifier:"${doi.replace(/[\\"]/g, "\\$&")}"`,
    "page[size]": "25",
    "disable-facets": "true",
    "fields[dois]": "doi,url,titles,types,relatedIdentifiers,rightsList",
  }).toString();
  async function lookup(url: URL) {
    try {
      return await (await request(url, { redirect: "error" })).json();
    } catch (error) {
      if (error instanceof Error && error.message === "Provider HTTP 404")
        return null;
      return undefined;
    }
  }
  const [crossrefPayload, dataCitePayload] = await Promise.all([
    lookup(crossrefURL),
    lookup(dataCiteURL),
  ]);
  return resourceLinks(doi, crossrefPayload, dataCitePayload);
}
