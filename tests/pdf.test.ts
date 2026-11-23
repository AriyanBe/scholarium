import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  downloadPDF,
  type PDFResponse,
} from "../services/api/src/pdf-download.js";
import { discoverPDFs, retrievePDF } from "../services/api/src/pdf.js";
import {
  loadReaderPDF,
  readLocalPDF,
  readPDFResponse,
} from "../apps/research/lib/pdf-loading.js";

const fixture = await readFile(
  new URL("./fixtures/pdf-selection.pdf", import.meta.url),
);
const doi = "10.1234/test";
const remote = "https://journal.org/article.pdf";
const signal = () => new AbortController().signal;
const resolve = async () => ["8.8.8.8"];

test("discovery ranks direct links first, merges duplicates, and uses licensed PMC Cloud PDFs", async () => {
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === "api.unpaywall.org")
      return Response.json({
        oa_locations: [
          { url: "https://journal.org/article" },
          { url_for_pdf: remote, version: "publishedVersion" },
        ],
      });
    if (url.hostname === "api.openalex.org")
      return Response.json({
        locations: [
          { is_oa: true, pdf_url: remote, license: "cc-by" },
          { is_oa: false, pdf_url: "https://journal.org/closed.pdf" },
        ],
      });
    if (url.hostname === "www.ebi.ac.uk")
      return Response.json({
        resultList: {
          result: [
            { doi, pmcid: "PMC123", isOpenAccess: "Y", inPMC: "Y" },
            { doi: "10.1234/other", pmcid: "PMC456", isOpenAccess: "Y" },
          ],
        },
      });
    if (url.searchParams.has("list-type")) {
      assert.equal(url.searchParams.get("prefix"), "PMC123.");
      return new Response(
        "<CommonPrefixes><Prefix>PMC123.2/</Prefix></CommonPrefixes>",
      );
    }
    assert.equal(url.pathname, "/metadata/PMC123.2.json");
    return Response.json({
      doi,
      license_code: "CC BY",
      is_pmc_openaccess: true,
      is_manuscript: true,
      pdf_url: "s3://pmc-oa-opendata/PMC123.2/PMC123.2.pdf",
    });
  };
  const d = await discoverPDFs(doi, fetcher, {
    UNPAYWALL_EMAIL: "test@example.com",
  });
  assert.equal(d.accessConfirmed, false);
  assert.deepEqual(d.warnings, []);
  assert.deepEqual(
    d.routes.slice(0, 2).map((r) => [r.kind, r.source, r.version, r.license]),
    [
      ["open-access-pdf", "PubMed Central", "acceptedVersion", "CC BY"],
      ["open-access-pdf", "journal.org", "publishedVersion", "cc-by"],
    ],
  );
  assert.equal(d.routes.filter((r) => r.url === remote).length, 1);
  const tried: string[] = [];
  const pdf = await retrievePDF(d, signal(), async (url) => {
    tried.push(url);
    if (url !== remote) throw Error("temporary source failure");
    return fixture;
  });
  assert.equal(tried.length, 2);
  assert.equal(pdf?.bytes, fixture);
  assert.equal(pdf?.source.source, "journal.org");
});

test("missing metadata is neutral, while rate limits and malformed metadata are reported", async () => {
  const missing = await discoverPDFs(
    "10.1093/nutrit/nuag103",
    async () => new Response(null, { status: 404 }),
    { UNPAYWALL_EMAIL: "test@example.com" },
  );
  assert.deepEqual(missing.warnings, []);
  assert.deepEqual(
    missing.routes.map((r) => r.kind),
    ["publisher"],
  );
  assert.equal(await retrievePDF(missing, signal()), null);
  const partial = await discoverPDFs(
    "10.1371/journal.pone.0000308",
    async (input) =>
      String(input).includes("unpaywall")
        ? new Response(null, { status: 429 })
        : Response.json({ unexpected: true }),
    { UNPAYWALL_EMAIL: "test@example.com" },
  );
  assert.equal(partial.routes[0]?.source, "PLOS");
  assert.equal(partial.warnings.length, 3);
  await assert.rejects(
    discoverPDFs("https://example.com", async () =>
      assert.fail("unexpected lookup"),
    ),
    /Invalid DOI/,
  );
});

function response(
  status = 200,
  headers: PDFResponse["headers"] = {},
  bytes: Uint8Array = fixture,
): PDFResponse {
  return {
    status,
    headers,
    close() {},
    body: {
      async *[Symbol.asyncIterator]() {
        yield bytes.subarray(0, 3);
        yield bytes.subarray(3);
      },
    },
  };
}

test("downloader pins DNS and validates every redirect before connecting", async () => {
  const addresses: string[] = [];
  const bytes = await downloadPDF(remote, signal(), {
    resolve: async (host) => [host === "journal.org" ? "8.8.8.8" : "1.1.1.1"],
    connect: async (url, pinned) => {
      addresses.push(pinned);
      return url.hostname === "journal.org"
        ? response(302, { location: "https://cdn.journal.org/verified" })
        : response(200, { "content-type": "binary/octet-stream" });
    },
  });
  assert.deepEqual(bytes, fixture);
  assert.deepEqual(addresses, ["8.8.8.8", "1.1.1.1"]);
  for (const address of [
    "127.0.0.1",
    "169.254.169.254",
    "10.0.0.1",
    "192.0.2.4",
    "100.64.0.1",
    "240.0.0.1",
    "::ffff:127.0.0.1",
  ]) {
    await assert.rejects(
      downloadPDF(remote, signal(), {
        resolve: async () => ["8.8.8.8", address],
        connect: async () => assert.fail("Unsafe connection"),
      }),
      /Unsafe PDF address/,
    );
  }
  await assert.rejects(
    downloadPDF(remote, signal(), {
      resolve: async (host) =>
        host === "journal.org" ? ["8.8.8.8"] : ["127.0.0.1"],
      connect: async (url) => {
        assert.equal(url.hostname, "journal.org");
        return response(302, { location: "https://rebound.journal.org/" });
      },
    }),
    /Unsafe PDF address/,
  );
  for (const url of [
    "https://2130706433/",
    "https://[::1]/",
    "http://journal.org/",
    "https://journal.org:8080/",
    "https://name:pwd@journal.org/",
  ])
    await assert.rejects(
      downloadPDF(url, signal(), {
        resolve: async () => assert.fail("Unsafe DNS lookup"),
      }),
      /Unsafe PDF destination/,
    );
});

test("downloader rejects redirects, oversized bodies, fake PDFs, incomplete files and stalled DNS", async () => {
  const request = (res: PDFResponse, limit?: number) =>
    downloadPDF(remote, signal(), { resolve, connect: async () => res, limit });
  await assert.rejects(
    request(response(302, { location: remote })),
    /redirect loop/,
  );
  await assert.rejects(
    downloadPDF(remote, signal(), {
      resolve,
      connect: async (url) => response(302, { location: url.pathname + "x" }),
    }),
    /redirect/,
  );
  await assert.rejects(request(response(429)), /did not serve/);
  await assert.rejects(
    request(response(200, { "content-type": "text/html" })),
    /format/,
  );
  await assert.rejects(
    request(
      response(
        200,
        { "content-type": "application/pdf" },
        Buffer.from("<html>Denied</html>"),
      ),
    ),
    /header/,
  );
  await assert.rejects(
    request(response(200, { "content-length": "100000001" })),
    /size limit/,
  );
  await assert.rejects(request(response(), 100), /size limit/);
  await assert.rejects(
    request(response(200, {}, Buffer.from("%PDF-1.7\n"))),
    /incomplete/,
  );
  const controller = new AbortController();
  const stalled = downloadPDF(remote, controller.signal, {
    resolve: () => new Promise(() => {}),
    connect: async () => assert.fail(),
  });
  controller.abort(Error("test timeout"));
  await assert.rejects(stalled, /test timeout/);
});

test("reader starts automatic loading, discards stale results, and accepts manual fallback", async () => {
  const local = await readLocalPDF({
    size: fixture.length,
    arrayBuffer: async () => Uint8Array.from(fixture).buffer,
  });
  await assert.rejects(
    readLocalPDF({ size: 1, arrayBuffer: async () => new ArrayBuffer(1) }),
    /not a PDF/,
  );
  const remotePDF = await readPDFResponse(
    new Response(Uint8Array.from(fixture), {
      headers: {
        "content-type": "application/pdf",
        "x-scholarium-pdf-source": encodeURIComponent(
          JSON.stringify({ source: "PLOS", license: null, version: null }),
        ),
      },
    }),
  );
  assert.equal(remotePDF.source?.source, "PLOS");
  const legacy = await readPDFResponse(new Response(Uint8Array.from(fixture), {
    headers: {
      "content-type": "application/pdf",
      "x-researcher-pdf-source": encodeURIComponent(JSON.stringify(remotePDF.source)),
    },
  }));
  assert.deepEqual(legacy.source, remotePDF.source);
  assert.equal(local.source, null);
  let started = 0;
  const cancelled = loadReaderPDF(
    async () => {
      started++;
      return local;
    },
    () => assert.fail(),
    () => assert.fail(),
  );
  cancelled();
  let finish!: (pdf: typeof local) => void;
  let observed!: AbortSignal;
  const previous = loadReaderPDF(
    (requestSignal) => {
      started++;
      observed = requestSignal;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
    () => assert.fail("stale result"),
    () => assert.fail(),
  );
  await Promise.resolve();
  previous();
  finish(local);
  assert.ok(observed.aborted);
  const result = await new Promise((resolve, reject) => {
    loadReaderPDF(
      async () => {
        started++;
        return remotePDF;
      },
      resolve,
      reject,
    );
  });
  assert.equal(result, remotePDF);
  assert.equal(started, 2);
});
