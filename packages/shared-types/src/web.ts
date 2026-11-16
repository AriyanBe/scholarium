import type { Paper } from "./index.js";
export interface SearchResult {
  papers: (Paper & { reasons?: string[] })[];
  warnings: string[];
}
export interface SavedPaper {
  id: string;
  user_id: string;
  paper_id: string;
  metadata: Paper;
  status: "to_read" | "reading" | "finished" | "archived";
  note: string;
  tags: string[];
  favorite: boolean;
  revision: number;
}
export interface Collection {
  id: string;
  name: string;
  parent_id: string | null;
}
export interface Annotation {
  id: string;
  paper_id: string;
  page: number;
  kind: "highlight" | "underline" | "note" | "bookmark";
  text: string;
  bounds: {
    document?: string;
    quote?: string;
    start?: number;
    end?: number;
    rects?: { x: number; y: number; width: number; height: number }[];
  } | null;
  revision: number;
}
export interface ReadingProgress {
  paper_id: string;
  page: number;
  fraction: number;
}
export interface Follow {
  id: string;
  kind: "author" | "journal";
  provider_id: string;
  label: string;
}
export interface DirectoryItem {
  id: string;
  name: string;
  detail: string;
  url: string;
}
export interface ArticleSection {
  heading: string;
  paragraphs: string[];
}
export interface FullText {
  available: boolean;
  pmcid?: string;
  source?: string;
  license?: string;
  sections: ArticleSection[];
  reason?: string;
}
export interface NewsItem {
  id: string;
  title: string;
  url: string;
  published: string | null;
  source: string;
}
export function safeExternalURL(
  value: string | undefined | null,
): string | null {
  try {
    const u = new URL(value ?? "");
    return u.protocol === "https:" && !u.username && !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export function canonicalPaperId(paper: Paper): string {
  return paper.doi
    ? `doi:${paper.doi.toLowerCase()}`
    : paper.pmid
      ? `pmid:${paper.pmid}`
      : paper.id;
}
