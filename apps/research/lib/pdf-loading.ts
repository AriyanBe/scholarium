import {
  hasPDFHeader,
  MAX_PDF_BYTES,
  pdfSourceHeader,
  legacyPdfSourceHeader,
  type PDFSource,
} from "../../../packages/shared-types/src/pdf";

export type ReaderPDF = { bytes: ArrayBuffer; source: PDFSource | null };
const recentPDFs = new Map<string, ReaderPDF>();
export function cachedReaderPDF(key: string) {
  return recentPDFs.get(key);
}
export function rememberReaderPDF(key: string, pdf: ReaderPDF) {
  recentPDFs.delete(key);
  recentPDFs.set(key, pdf);
  let size = [...recentPDFs.values()].reduce(
    (total, item) => total + item.bytes.byteLength,
    0,
  );
  for (const [id, item] of recentPDFs) {
    if (size <= MAX_PDF_BYTES && recentPDFs.size <= 3) break;
    recentPDFs.delete(id);
    size -= item.bytes.byteLength;
  }
}

export async function readPDFResponse(response: Response): Promise<ReaderPDF> {
  if (
    response.headers.get("content-type")?.split(";")[0] !== "application/pdf" ||
    !response.body
  )
    throw Error("The server did not return a PDF.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_PDF_BYTES) throw Error("The PDF exceeds 100 MB.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (!hasPDFHeader(bytes))
    throw Error("The server did not return a valid PDF.");
  let source: PDFSource | null = null;
  try {
    const info = JSON.parse(
      decodeURIComponent(response.headers.get(pdfSourceHeader) ?? response.headers.get(legacyPdfSourceHeader) ?? ""),
    );
    if (
      typeof info.source === "string" &&
      (info.license === null || typeof info.license === "string") &&
      (info.version === null || typeof info.version === "string")
    )
      source = {
        source: info.source,
        license: info.license,
        version: info.version,
      };
  } catch {
    // PDF rendering does not depend on attribution headers.
  }
  return { bytes: bytes.buffer, source };
}

export async function readLocalPDF(
  file: Pick<File, "size" | "arrayBuffer">,
): Promise<ReaderPDF> {
  if (file.size > MAX_PDF_BYTES) throw Error("Choose a PDF of 100 MB or less.");
  const bytes = await file.arrayBuffer();
  if (!hasPDFHeader(new Uint8Array(bytes)))
    throw Error("The selected file is not a PDF.");
  return { bytes, source: null };
}

export function loadReaderPDF(
  load: (signal: AbortSignal) => Promise<ReaderPDF>,
  ready: (pdf: ReaderPDF) => void,
  failed: (error: unknown) => void,
): () => void {
  const controller = new AbortController();
  // Let React dispose of a superseded effect before starting its network request.
  void Promise.resolve().then(async () => {
    if (controller.signal.aborted) return;
    try {
      const pdf = await load(controller.signal);
      if (!controller.signal.aborted) ready(pdf);
    } catch (error) {
      if (!controller.signal.aborted) failed(error);
    }
  });
  return () => controller.abort();
}
