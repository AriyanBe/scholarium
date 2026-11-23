export const MAX_PDF_BYTES = 100_000_000;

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
