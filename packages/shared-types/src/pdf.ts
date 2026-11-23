export const MAX_PDF_BYTES = 100_000_000;
export const pdfSourceHeader = "X-Scholarium-PDF-Source";
export const legacyPdfSourceHeader = "X-Researcher-PDF-Source";

export interface PDFSource {
  source: string;
  license: string | null;
  version: string | null;
}

export function hasPDFHeader(bytes: Uint8Array): boolean {
  return /^%PDF-\d\.\d(?:\r|\n)/.test(
    new TextDecoder().decode(bytes.subarray(0, 10)),
  );
}
