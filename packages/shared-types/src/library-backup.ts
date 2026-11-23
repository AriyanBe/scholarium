import { z } from "zod";
import {
  normalizeDOI,
  normalizePMID,
  paperSchema,
  type Paper,
} from "./index.js";
export const MAX_BACKUP_BYTES = 8_000_000;
export const libraryFormat = "scholarium-library";
const originalFormat = "researcher-library";
export const BACKUP_TABLES = {
  saved_papers: "id,paper_id,metadata,status,favorite,tags,note",
  collections: "id,name,parent_id",
  collection_items: "collection_id,saved_paper_id",
  annotations: "id,paper_id,page,kind,text,bounds",
  reading_progress:
    "paper_id,paper,page,fraction,mode,pdf_zoom,full_scroll,completed,last_opened_at,updated_at",
  user_preferences:
    "interests,journals,history_enabled,behavioral,notifications_enabled",
} as const;
const id = z.string().min(1).max(600);
const date = z.iso.datetime({ offset: true });
const page = z.number().int().min(0).max(1_000_000);
const unit = z.number().min(0).max(1);
const labels = z.array(z.string().max(500)).max(1000);
const bounds = z.object({
  document: z.string().max(1000).optional(),
  section: z.number().int().min(0).max(1_000_000).optional(),
  quote: z.string().max(100000).optional(),
  start: page.optional(),
  end: page.optional(),
  rects: z
    .array(
      z.object({
        x: z.number(),
        y: z.number(),
        width: z.number(),
        height: z.number(),
      }),
    )
    .max(10000)
    .optional(),
});
export const backupSchema = z.object({
  manifest: z.object({
    format: z.enum([libraryFormat, originalFormat]).transform(() => libraryFormat),
    version: z.literal(1),
    exportedAt: date,
  }),
  saved_papers: z
    .array(
      z.object({
        id: z.uuid(),
        paper_id: id,
        metadata: paperSchema,
        status: z.enum(["to_read", "reading", "finished", "archived"]),
        favorite: z.boolean(),
        tags: labels,
        note: z.string().max(100000),
      }),
    )
    .max(50000),
  collections: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string().min(1).max(200),
        parent_id: z.uuid().nullable(),
      }),
    )
    .max(50000),
  collection_items: z
    .array(z.object({ collection_id: z.uuid(), saved_paper_id: z.uuid() }))
    .max(100000),
  annotations: z
    .array(
      z.object({
        id: z.uuid(),
        paper_id: id,
        page,
        kind: z.enum(["highlight", "underline", "note", "bookmark"]),
        text: z.string().max(100000),
        bounds: bounds.nullable(),
      }),
    )
    .max(50000),
  reading_progress: z
    .array(
      z.object({
        paper_id: id,
        paper: paperSchema.nullable(),
        page,
        fraction: unit,
        mode: z.enum(["abstract", "full", "pdf"]),
        pdf_zoom: z.number().min(0.25).max(5),
        full_scroll: unit,
        completed: z.boolean(),
        last_opened_at: date.nullable(),
        updated_at: date,
      }),
    )
    .max(50000),
  user_preferences: z
    .object({
      interests: labels,
      journals: labels,
      history_enabled: z.boolean(),
      behavioral: z.boolean().optional(),
      notifications_enabled: z.boolean().optional(),
    })
    .nullable(),
});
export type LibraryBackup = z.infer<typeof backupSchema>;

// The deployed v1 transaction checks the original manifest identifier. Adapt
// at the RPC boundary so both generations can restore without changing SQL.
export function libraryRestoreArgs(backup: LibraryBackup) {
  return { backup: { ...backup, manifest: { ...backup.manifest, format: originalFormat } } };
}

export function paperKeys(paper: Paper, ref: string): string[] {
  const doi = normalizeDOI(paper.doi);
  const pmid = normalizePMID(paper.pmid);
  return [
    ...new Set([
      ...(doi ? ["doi:" + doi] : []),
      ...(pmid ? ["pmid:" + pmid] : []),
      ref,
    ]),
  ];
}

export function prepareBackup(value: unknown): LibraryBackup {
  const backup = backupSchema.parse(value);
  const collections = new Map(
    backup.collections.map((item) => [item.id, item]),
  );
  const papers = new Set(backup.saved_papers.map((item) => item.id));
  if (
    collections.size !== backup.collections.length ||
    papers.size !== backup.saved_papers.length
  )
    throw Error("The backup contains duplicate record IDs.");
  const sorted: LibraryBackup["collections"] = [];
  const visited = new Set<string>();
  for (const collection of collections.values()) {
    let next: typeof collection | undefined = collection;
    const chain = new Map<string, typeof collection>();
    while (next && !visited.has(next.id)) {
      if (chain.has(next.id))
        throw Error("The backup contains a collection cycle.");
      chain.set(next.id, next);
      const parent: string | null = next.parent_id;
      next = parent ? collections.get(parent) : undefined;
      if (parent && !next)
        throw Error("The backup references a missing parent collection.");
    }
    for (const item of [...chain.values()].reverse()) {
      visited.add(item.id);
      sorted.push(item);
    }
  }
  if (
    backup.collection_items.some(
      (item) =>
        !collections.has(item.collection_id) ||
        !papers.has(item.saved_paper_id),
    )
  )
    throw Error("The backup contains an invalid collection membership.");
  return { ...backup, collections: sorted };
}

export function previewBackup(
  backup: LibraryBackup,
  existing: { metadata: Paper; paper_id: string }[],
) {
  const seen = new Set(
    existing.flatMap((item) => paperKeys(item.metadata, item.paper_id)),
  );
  let duplicate = 0;
  for (const item of backup.saved_papers) {
    const keys = paperKeys(item.metadata, item.paper_id);
    if (keys.some((key) => seen.has(key))) duplicate++;
    keys.forEach((key) => seen.add(key));
  }
  return { duplicate, added: backup.saved_papers.length - duplicate };
}
