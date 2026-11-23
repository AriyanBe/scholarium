export type SearchItem = {
  str: string;
  hasEOL?: boolean;
  transform?: number[];
  width?: number;
};
export type SearchPage = {
  text: string;
  spans: { start: number; end: number; index: number }[];
};
export type PDFMatch = { page: number; start: number; end: number };

export function indexPDFPage(items: SearchItem[]): SearchPage {
  const spans: SearchPage["spans"] = [];
  let text = "";
  let previous: SearchItem | undefined;
  items.forEach((item, index) => {
    if (previous && item.str && !/\s$/.test(text) && !/^\s/.test(item.str)) {
      const before = previous.transform;
      const after = item.transform;
      const gap =
        (after?.[4] ?? 0) - (before?.[4] ?? 0) - (previous.width ?? 0);
      const height = Math.max(1, Math.abs(before?.[3] ?? 1));
      if (
        previous.hasEOL ||
        (before &&
          after &&
          (Math.abs((before[5] ?? 0) - (after[5] ?? 0)) > height * 0.4 ||
            gap > height * 0.18))
      )
        text += " ";
    }
    const start = text.length;
    text += item.str;
    if (item.str) spans.push({ start, end: text.length, index });
    if (item.str || item.hasEOL) previous = item;
  });
  return { text, spans };
}

export function findPDFMatches(
  index: SearchPage,
  page: number,
  query: string,
  caseSensitive: boolean,
  limit = 10000,
): PDFMatch[] {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!words.length || limit <= 0) return [];
  const pattern = words
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  const matches: PDFMatch[] = [];
  for (const hit of index.text.matchAll(
    new RegExp(pattern, caseSensitive ? "gu" : "giu"),
  )) {
    matches.push({ page, start: hit.index, end: hit.index + hit[0].length });
    if (matches.length >= limit) break;
  }
  return matches;
}

export function nextPDFMatch(index: number, count: number, step: number) {
  return count ? (index + step + count) % count : -1;
}
