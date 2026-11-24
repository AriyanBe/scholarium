import { z } from "zod";
import { normalizeDOI } from "../../../packages/shared-types/src/index.js";
import type { PDFSource } from "../../../packages/shared-types/src/pdf.js";
import { httpsURL } from "./security.js";
import { downloadPDF, pdfURL } from "./pdf-download.js";

type Route = PDFSource & {
  url: string;
  kind: "publisher" | "open-access" | "open-access-pdf";
};
export type PDFDiscovery = {
  routes: Route[];
  warnings: string[];
  accessConfirmed: false;
  closedAccessSource?: "Unpaywall" | "OpenAlex";
};

const location = z.looseObject({
  url_for_pdf: z.unknown().optional(),
  url_for_landing_page: z.unknown().optional(),
  url: z.unknown().optional(),
  pdf_url: z.unknown().optional(),
  landing_page_url: z.unknown().optional(),
  is_oa: z.unknown().optional(),
  version: z.unknown().optional(),
  license: z.unknown().optional(),
});
const unpaywall = z.object({
  oa_status: z.string().optional(),
  oa_locations: z.array(location),
});
const openAlex = z.object({
  open_access: z.object({ oa_status: z.string().optional() }).nullish(),
  locations: z.array(location),
});
const europePMC = z.object({
  resultList: z.object({
    result: z.array(
      z.object({
        doi: z.unknown().optional(),
        pmcid: z.unknown().optional(),
        isOpenAccess: z.unknown().optional(),
        inPMC: z.unknown().optional(),
        license: z.unknown().optional(),
      }),
    ),
  }),
});
const term = (value: unknown) =>
  typeof value === "string" && /^[a-z0-9][a-z0-9 ._-]{0,79}$/i.test(value)
    ? value
    : null;
const noLicense = { license: null, version: null };
const published = "publishedVersion";
const pdfKind = "open-access-pdf";

export function accessDOI(raw: string): string | null {
  const doi = normalizeDOI(raw);
  return doi &&
    doi.length <= 255 &&
    /^[\x21-\x7e]+$/.test(doi) &&
    !/["\\]/.test(doi) &&
    !/\/\.{1,2}(?:\/|$)/.test(doi)
    ? doi
    : null;
}

async function metadataText(
  url: URL,
  fetcher: typeof fetch,
): Promise<string | null> {
  const response = await fetcher(url, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404) return null;
    throw new Error("Metadata source unavailable");
  }
  if (!response.body) throw new Error("Missing metadata");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > 2_000_000) throw new Error("Metadata too large");
      chunks.push(value);
    }
    return Buffer.concat(chunks, total).toString("utf8");
  } finally {
    await reader.cancel();
  }
}

async function metadata(url: URL, fetcher: typeof fetch): Promise<unknown> {
  const text = await metadataText(url, fetcher);
  return text === null ? null : JSON.parse(text);
}

async function pmcPDFs(
  pmcid: string,
  doi: string,
  fetcher: typeof fetch,
): Promise<Route[]> {
  const bucket = "https://pmc-oa-opendata.s3.amazonaws.com";
  const list = new URL(bucket);
  list.search = new URLSearchParams({
    "list-type": "2",
    prefix: pmcid + ".",
    delimiter: "/",
    "max-keys": "10",
  }).toString();
  const text = await metadataText(list, fetcher);
  const versions = [
    ...(text ?? "").matchAll(
      new RegExp("<Prefix>(" + pmcid + "\\.\\d+)/</Prefix>", "g"),
    ),
  ];
  const results = await Promise.allSettled(
    versions.slice(0, 5).map(async ([, id]): Promise<Route[]> => {
      const record = z
        .object({
          doi: z.unknown(),
          pdf_url: z.unknown().optional(),
          license_code: z.unknown(),
          is_manuscript: z.unknown(),
          is_pmc_openaccess: z.unknown(),
        })
        .parse(
          await metadata(new URL(`/metadata/${id}.json`, bucket), fetcher),
        );
      const license = term(record.license_code);
      if (
        normalizeDOI(record.doi) !== doi ||
        (record.is_pmc_openaccess !== true &&
          record.is_pmc_openaccess !== "yes") ||
        !license ||
        !/^cc(?:0|[- ]by(?:[- ](?:sa|nd))?)$/i.test(license) ||
        typeof record.pdf_url !== "string"
      )
        return [];
      const url = pdfURL(
        record.pdf_url.replace(/^s3:\/\/pmc-oa-opendata\//, bucket + "/"),
      );
      if (url.origin !== bucket || url.pathname !== `/${id}/${id}.pdf`)
        return [];
      return [
        {
          kind: pdfKind,
          url: url.href,
          source: "PubMed Central",
          license,
          version:
            record.is_manuscript === true || record.is_manuscript === "yes"
              ? "acceptedVersion"
              : record.is_manuscript === false || record.is_manuscript === "no"
                ? published
                : null,
        },
      ];
    }),
  );
  if (results.length && results.every((r) => r.status === "rejected"))
    throw Error("PMC version metadata unavailable");
  return results
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .sort(
      (a, b) =>
        Number(b.version === published) - Number(a.version === published),
    );
}

function addLocations(
  entries: z.infer<typeof location>[],
  provider: "Unpaywall" | "OpenAlex",
): Route[] {
  return entries.slice(0, 40).flatMap((entry) => {
    if (provider === "OpenAlex" && entry.is_oa !== true) return [];
    const direct = entry.url_for_pdf ?? entry.pdf_url;
    const landing =
      entry.url_for_landing_page ?? entry.landing_page_url ?? entry.url;
    const info = { license: term(entry.license), version: term(entry.version) };
    const routes: Route[] = [];
    if (typeof direct === "string") {
      try {
        const url = pdfURL(direct);
        const source = [
          "pmc.ncbi.nlm.nih.gov",
          "www.ncbi.nlm.nih.gov",
        ].includes(url.hostname)
          ? "PubMed Central"
          : url.hostname === "journals.plos.org"
            ? "PLOS"
            : url.hostname === "europepmc.org"
              ? "Europe PMC"
              : url.hostname;
        routes.push({ ...info, url: url.href, source, kind: pdfKind });
      } catch {
        // An unsafe candidate does not invalidate the rest of the record.
      }
    }
    const url = typeof landing === "string" ? httpsURL(landing) : null;
    if (url)
      routes.push({ ...info, url, source: provider, kind: "open-access" });
    return routes;
  });
}

export async function discoverPDFs(
  rawDOI: string,
  fetcher = fetch,
  env = process.env,
): Promise<PDFDiscovery> {
  const doi = accessDOI(rawDOI);
  if (!doi) throw new Error("Invalid DOI");
  const europe = new URL(
    "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
  );
  europe.search = new URLSearchParams({
    query: `DOI:"${doi}"`,
    format: "json",
    resultType: "core",
    pageSize: "5",
  }).toString();
  const alex = new URL(
    `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`,
  );
  alex.searchParams.set("select", "locations,open_access");
  if (env.OPENALEX_API_KEY)
    alex.searchParams.set("api_key", env.OPENALEX_API_KEY);
  const unpay = new URL(
    `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}`,
  );
  if (env.UNPAYWALL_EMAIL) unpay.searchParams.set("email", env.UNPAYWALL_EMAIL);

  let unpayStatus: string | undefined, alexStatus: string | undefined;
  const providers = [
    [
      "Europe PMC",
      async () => {
        const data = await metadata(europe, fetcher).catch(async () => {
          const converter = new URL(
            "https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/",
          );
          converter.search = new URLSearchParams({
            ids: doi,
            idtype: "doi",
            format: "json",
            tool: "Scholarium",
            ...(env.CONTACT_EMAIL ? { email: env.CONTACT_EMAIL } : {}),
          }).toString();
          const result = await metadata(converter, fetcher);
          return {
            resultList: {
              result: z
                .object({
                  records: z.array(
                    z.object({
                      doi: z.unknown().optional(),
                      pmcid: z.unknown().optional(),
                    }),
                  ),
                })
                .parse(result)
                .records.map((record) => ({ ...record, inPMC: "Y" })),
            },
          };
        });
        if (!data) return [];
        const articles = europePMC
          .parse(data)
          .resultList.result.filter(
            (article) =>
              normalizeDOI(article.doi) === doi &&
              typeof article.pmcid === "string" &&
              /^PMC\d+$/.test(article.pmcid),
          );
        const ids = [
          ...new Set(articles.map((article) => article.pmcid as string)),
        ].slice(0, 2);
        const cloud = await Promise.allSettled(
          ids.map((id) => pmcPDFs(id, doi, fetcher)),
        );
        if (cloud.some((result) => result.status === "rejected"))
          warnings.push(
            "PubMed Central PDF lookup is temporarily unavailable.",
          );
        return [
          ...cloud.flatMap((result) =>
            result.status === "fulfilled" ? result.value : [],
          ),
          ...articles.flatMap((article): Route[] => {
            if (
              normalizeDOI(article.doi) !== doi ||
              article.isOpenAccess !== "Y" ||
              article.inPMC !== "Y" ||
              typeof article.pmcid !== "string" ||
              !/^PMC\d+$/.test(article.pmcid)
            )
              return [];
            const url = `https://pmc.ncbi.nlm.nih.gov/articles/${article.pmcid}/`;
            const info = {
              source: "PubMed Central",
              version: null,
              license: term(article.license),
            };
            return [{ ...info, url, kind: "open-access" }];
          }),
        ];
      },
    ],
    [
      "Unpaywall",
      async () => {
        if (!env.UNPAYWALL_EMAIL) return [];
        const data = await metadata(unpay, fetcher);
        if (!data) return [];
        const result = unpaywall.parse(data);
        unpayStatus = result.oa_status;
        return addLocations(result.oa_locations, "Unpaywall");
      },
    ],
    [
      "OpenAlex",
      async () => {
        const data = await metadata(alex, fetcher);
        if (!data) return [];
        const result = openAlex.parse(data);
        alexStatus = result.open_access?.oa_status;
        return addLocations(result.locations, "OpenAlex");
      },
    ],
  ] as const;
  const warnings: string[] = [];
  const results = await Promise.allSettled(providers.map(([, load]) => load()));
  const routes: Route[] = [];
  // PLOS publishes openly and provides a direct printable endpoint for these journals.
  const journal =
    /^10\.1371\/journal\.(pone|pbio|pmed|pcbi|pgen|ppat|pntd)\.\d+$/.exec(
      doi,
    )?.[1];
  const plos = {
    pone: "plosone",
    pbio: "plosbiology",
    pmed: "plosmedicine",
    pcbi: "ploscompbiol",
    pgen: "plosgenetics",
    ppat: "plospathogens",
    pntd: "plosntds",
  } as Record<string, string>;
  if (journal) {
    const query = new URLSearchParams({ id: doi, type: "printable" });
    routes.push({
      url: `https://journals.plos.org/${plos[journal]}/article/file?${query}`,
      kind: pdfKind,
      source: "PLOS",
      version: published,
      license: null,
    });
  }
  results.forEach((result, index) => {
    if (result.status === "fulfilled") routes.push(...result.value);
    else
      warnings.push(
        `${providers[index]?.[0] ?? "Provider"} access lookup is temporarily unavailable.`,
      );
  });
  routes.push({
    url: "https://doi.org/" + doi.split("/").map(encodeURIComponent).join("/"),
    kind: "publisher",
    source: "DOI",
    ...noLicense,
  });
  const unique = new Map<string, Route>();
  for (const route of routes.sort(
    (a, b) => Number(b.kind === pdfKind) - Number(a.kind === pdfKind),
  )) {
    const url = new URL(route.url);
    url.hash = "";
    const old = unique.get(url.href);
    if (!old) unique.set(url.href, route);
    else if (old.kind === route.kind)
      unique.set(url.href, {
        ...old,
        license: old.license ?? route.license,
        version: old.version ?? route.version,
      });
  }
  const closed =
    routes.every((route) => route.kind === "publisher") &&
    [unpayStatus, alexStatus].every(
      (status) => status === undefined || status === "closed",
    );
  const closedAccessSource =
    closed && unpayStatus === "closed"
      ? "Unpaywall"
      : closed && alexStatus === "closed"
        ? "OpenAlex"
        : undefined;
  return {
    routes: [...unique.values()],
    warnings,
    accessConfirmed: false,
    closedAccessSource,
  };
}

export async function retrievePDF(
  discovery: PDFDiscovery,
  signal: AbortSignal,
  download = downloadPDF,
): Promise<{ bytes: Buffer; source: PDFSource } | null> {
  for (const { url, source, license, version } of discovery.routes
    .filter((r) => r.kind === pdfKind)
    .slice(0, 6)) {
    if (signal.aborted) break;
    // PMC website links remain available for readers. Automatic retrieval uses
    // only the licensed copies identified through PMC Cloud.
    if (new URL(url).hostname === "pmc.ncbi.nlm.nih.gov") continue;
    try {
      return {
        bytes: await download(
          url,
          AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        ),
        source: { source, license, version },
      };
    } catch {
      // Fall through to the next provider location without disclosing upstream details.
    }
  }
  return null;
}
