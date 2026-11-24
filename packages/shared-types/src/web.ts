import type { Paper } from "./index.js";
export interface SearchResult {
  papers: (Paper & { reasons?: string[] })[];
  warnings: string[];
}
export interface FeedResult extends SearchResult {
  nextPage: number | null;
}
export const researchDisciplines = {
  "11": "Biology",
  "13": "Genetics, genomics & biochemistry",
  "16": "Chemistry",
  "17": "Computer science",
  "26": "Mathematics",
  "27": "Medicine",
  "28": "Neuroscience",
  "31": "Physics & astronomy",
  "33": "Social sciences",
} as const;
export interface AdvancedSearchResult extends SearchResult {
  mode: "keyword" | "hybrid";
  total: number;
  page: number;
}
export interface TrendingResult {
  papers: (Paper & { reasons: string[] })[];
}
export interface AuthorTimeline {
  id: string;
  name: string;
  orcid: string | null;
  affiliations: string[];
  years: { year: number; count: number }[];
  papers: Paper[];
  topics: { name: string; count: number }[];
  coauthors: { id: string; name: string; count: number }[];
  next: string | null;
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
    section?: number;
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
  mode?: "abstract" | "full" | "pdf";
  pdf_zoom?: number;
  full_scroll?: number;
  completed?: boolean;
  last_opened_at?: string | null;
  updated_at?: string;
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
  citations?: ArticleCitation[];
}
export interface ArticleCitation {
  paragraph: number;
  start: number;
  end: number;
  refs: string[];
}
export interface ArticleReference {
  id: string;
  title: string;
  authors: string[];
  journal: string;
  year: string;
  doi: string | null;
  pmid: string | null;
  original: string;
}
export interface ArticleMaterial {
  kind: "figure" | "table" | "supplement";
  label: string;
  caption: string;
  section: number | null;
  url: string | null;
  rows?: { text: string; heading: boolean }[][];
}
export interface PaperResource {
  type: string;
  title: string;
  identifier: string;
  url: string;
  provider: "Crossref" | "DataCite";
  repository: string | null;
  license: string | null;
  relationship: string;
}
export interface PublicationNotice {
  type: "retraction" | "correction" | "expression of concern" | "reinstatement";
  source: "Publisher via Crossref" | "Retraction Watch via Crossref";
  noticeDOI: string;
  noticeURL: string;
  date: string | null;
}
export interface FullText {
  partial?: boolean;
  available: boolean;
  pmcid?: string;
  source?: string;
  license?: string;
  sections: ArticleSection[];
  references?: ArticleReference[];
  materials?: ArticleMaterial[];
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
