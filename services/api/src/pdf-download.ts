import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { BlockList, isIP } from "node:net";
import {
  hasPDFHeader,
  MAX_PDF_BYTES,
} from "../../../packages/shared-types/src/pdf.js";

const blocked = new BlockList();
for (const [ip, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  blocked.addSubnet(ip, prefix);

export function pdfURL(value: string): URL {
  const url = new URL(value);
  const hostname = url.hostname.replace(/\.$/, "");
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    isIP(hostname) ||
    !hostname.includes(".") ||
    hostname.startsWith("[") ||
    /\.(?:localhost|local|internal|test|invalid|example|onion|home\.arpa)$/.test(
      hostname,
    )
  )
    throw new Error("Unsafe PDF destination");
  url.hash = "";
  return url;
}

type Resolve = (host: string) => Promise<string[]>;
const resolveIPv4: Resolve = async (host) =>
  (await lookup(host, { family: 4, all: true })).map(
    (answer) => answer.address,
  );

export type PDFResponse = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: AsyncIterable<Uint8Array>;
  close(): void;
};
type Connect = (
  url: URL,
  address: string,
  signal: AbortSignal,
) => Promise<PDFResponse>;
const connectHTTPS: Connect = (url, address, signal) =>
  new Promise((resolve, reject) => {
    const req = get(
      url,
      {
        agent: false,
        rejectUnauthorized: true,
        family: 4,
        // This is the only address the socket can use. TLS still authenticates the URL host.
        lookup: (_host, _options, callback) => callback(null, address, 4),
        signal,
        headers: {
          Accept: "application/pdf, application/octet-stream",
          "Accept-Encoding": "identity",
        },
      },
      (res) =>
        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: res,
          close: () => res.destroy(),
        }),
    );
    req.on("error", reject);
  });

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

export async function downloadPDF(
  value: string,
  signal: AbortSignal,
  deps: { resolve?: Resolve; connect?: Connect; limit?: number } = {},
): Promise<Buffer> {
  const max = deps.limit ?? MAX_PDF_BYTES;
  const visited = new Set<string>();
  let url = pdfURL(value);
  for (let hop = 0; hop <= 3; hop++) {
    signal.throwIfAborted();
    if (
      url.hostname.replace(/\.$/, "") === "pmc.ncbi.nlm.nih.gov" ||
      (/^(?:www\.)?ncbi\.nlm\.nih\.gov\.?$/.test(url.hostname) &&
        url.pathname.startsWith("/pmc/"))
    )
      throw new Error("PMC downloads use the PMC Cloud Service");
    if (visited.has(url.href)) throw new Error("PDF redirect loop");
    visited.add(url.href);
    const ips = await abortable(
      (deps.resolve ?? resolveIPv4)(url.hostname),
      signal,
    );
    const [address] = ips;
    if (!address || ips.some((ip) => isIP(ip) !== 4 || blocked.check(ip)))
      throw new Error("Unsafe PDF address");
    signal.throwIfAborted();
    const res = await (deps.connect ?? connectHTTPS)(url, address, signal);
    try {
      const location = res.headers.location;
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        if (hop === 3 || typeof location !== "string")
          throw new Error("Invalid PDF redirect");
        url = pdfURL(new URL(location, url).href);
        continue;
      }
      if (res.status !== 200) throw new Error("Source did not serve a PDF");
      const type = String(res.headers["content-type"] ?? "")
        .split(";", 1)[0]
        ?.trim()
        .toLowerCase();
      const encoding = res.headers["content-encoding"];
      if (
        (type &&
          ![
            "application/pdf",
            "application/octet-stream",
            "binary/octet-stream",
          ].includes(type)) ||
        (encoding && encoding !== "identity")
      )
        throw new Error("Unexpected PDF response format");
      const declared = res.headers["content-length"];
      if (
        declared !== undefined &&
        (typeof declared !== "string" ||
          !/^\d+$/.test(declared) ||
          Number(declared) > max)
      )
        throw new Error("PDF exceeds size limit");
      const chunks: Uint8Array[] = [];
      let length = 0;
      let header: Buffer<ArrayBufferLike> = Buffer.alloc(0);
      for await (const chunk of res.body) {
        signal.throwIfAborted();
        length += chunk.byteLength;
        if (length > max) throw new Error("PDF exceeds size limit");
        if (header.length < 10) {
          header = Buffer.concat([
            header,
            chunk.subarray(0, 10 - header.length),
          ]);
          if (header.length === 10 && !hasPDFHeader(header))
            throw new Error("Invalid PDF header");
        }
        chunks.push(chunk);
      }
      if (declared !== undefined && length !== Number(declared))
        throw new Error("Incomplete PDF");
      const bytes = Buffer.concat(chunks, length);
      if (
        !hasPDFHeader(header) ||
        !/%%EOF[\x00\t\n\f\r ]*$/.test(bytes.subarray(-2048).toString("latin1"))
      )
        throw new Error("Invalid or incomplete PDF");
      return bytes;
    } finally {
      res.close();
    }
  }
  throw new Error("PDF redirect limit exceeded");
}
