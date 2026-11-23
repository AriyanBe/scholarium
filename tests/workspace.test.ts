import { test } from "node:test";
import { readBackupImport, largeBackupPreview } from "../apps/research/lib/backup-import.js";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import {
  emptyTabs,
  paperHref,
  updateTabs,
} from "../apps/research/lib/reader-tabs.js";
import { parseTheme, themeInitializer } from "../apps/research/lib/theme.js";
import {
  findPDFMatches,
  indexPDFPage,
  nextPDFMatch,
} from "../apps/research/lib/pdf-search.js";
import {
  libraryRestoreArgs,
  prepareBackup,
  previewBackup,
} from "../packages/shared-types/src/library-backup.js";
import { generateNotifications } from "../services/ingestion/src/notifications.js";
import { paperSchema } from "../packages/shared-types/src/index.js";
import type { SupabaseClient } from "@supabase/supabase-js";

test("backup import uses byte boundaries and previews a large manifest without writing", async () => {
  const backup = prepareBackup({
    manifest: { format: "researcher-library", version: 1, exportedAt: "2026-11-22T00:00:00Z" },
    saved_papers: [], collections: [], collection_items: [], annotations: [], reading_progress: [], user_preferences: null,
  });
  const body = JSON.stringify(backup);
  assert.equal((await readBackupImport(new Blob([body.padEnd(4_000_000)]))).kind, "api");
  const input = await readBackupImport(new Blob([body.padEnd(8_000_000)]));
  assert.equal(input.kind, "direct");
  if (input.kind === "direct")
    assert.deepEqual(largeBackupPreview(input.backup, backup), { added: 0, duplicate: 0, collections: 0, annotations: 0, progress: 0 });
  await assert.rejects(readBackupImport(new Blob(["é".repeat(4_000_001)])), /8 MB/);
  await assert.rejects(readBackupImport(new Blob(["{}".padEnd(4_000_001)])), /Invalid/);
});

test("tab state deduplicates URL references, closes, serializes and reopens", () => {
  const first = { ref: "doi:10.1234/a&b", title: "A paper" };
  const second = { ref: "pmid:1", title: "Second" };
  let state = updateTabs(updateTabs(emptyTabs, first, "open"), second, "open");
  state = updateTabs(state, { ...first, title: "" }, "open");
  assert.deepEqual(state.open, [first, second]);
  assert.equal(
    new URL(
      paperHref(first.ref),
      "https://scholarium.invalid",
    ).searchParams.get("ref"),
    first.ref,
  );
  state = JSON.parse(JSON.stringify(updateTabs(state, first, "close")));
  assert.deepEqual(state.closed, [first]);
  assert.deepEqual(updateTabs(state, first, "open"), {
    open: [second, first],
    closed: [],
  });
});

test("theme boot validates persisted values and defaults to system", () => {
  for (const value of ["sepia", "dark", "light", "system", "invalid", null]) {
    const dataset: { theme?: string } = {};
    runInNewContext(themeInitializer, {
      document: { documentElement: { dataset } },
      localStorage: { getItem: () => value },
    });
    assert.equal(dataset.theme, parseTheme(value));
  }
});

test("PDF search matches across split items and whitespace with literal and case-sensitive searches", () => {
  const index = indexPDFPage([
    { str: "Re" },
    { str: "search", hasEOL: true },
    { str: "data+" },
    { str: "  research data+" },
  ]);
  assert.equal(index.text, "Research data+  research data+");
  assert.deepEqual(findPDFMatches(index, 3, "research  data+", false), [
    { page: 3, start: 0, end: 14 },
    { page: 3, start: 16, end: 30 },
  ]);
  assert.equal(findPDFMatches(index, 3, "Research data+", true).length, 1);
  assert.equal(nextPDFMatch(1, 2, 1), 0);
  assert.equal(nextPDFMatch(0, 2, -1), 1);
});

const paper = paperSchema.parse({
  id: "fixture",
  title: "Fixture",
  authors: [],
  published: "2026-11-16",
  doi: "10.1234/example",
  pmid: "42",
  kind: "article",
  openAccess: true,
  sources: [],
});
test("backup schema rejects malformed references and strips secrets while preview detects PMID or DOI conflicts", () => {
  const saved = {
    id: "2b5d8f32-6f37-4226-ac34-6845d3d1c160",
    paper_id: "fixture",
    metadata: { ...paper, token: "secret" },
    status: "reading",
    favorite: false,
    tags: [],
    note: "Note",
  };
  const payload = {
    manifest: {
      format: "researcher-library",
      version: 1,
      exportedAt: "2026-11-16T00:00:00Z",
    },
    saved_papers: [saved],
    collections: [],
    collection_items: [],
    annotations: [],
    reading_progress: [],
    user_preferences: null,
    zotero_api_key: "secret",
  };
  const backup = prepareBackup(payload);
  assert.equal(backup.manifest.format, "scholarium-library");
  assert.deepEqual(prepareBackup(backup), backup);
  assert.deepEqual(libraryRestoreArgs(backup).backup.manifest, payload.manifest);
  assert.equal(backup.manifest.format, "scholarium-library");
  assert.ok(!JSON.stringify(backup).includes("secret"));
  assert.deepEqual(
    previewBackup(backup, [
      { paper_id: "pmid:42", metadata: { ...paper, doi: null } },
    ]),
    { duplicate: 1, added: 0 },
  );
  assert.throws(() =>
    prepareBackup({
      ...payload,
      manifest: { ...payload.manifest, version: 2 },
    }),
  );
  assert.throws(
    () =>
      prepareBackup({
        ...payload,
        collection_items: [
          { collection_id: saved.id, saved_paper_id: saved.id },
        ],
      }),
    /invalid collection/,
  );
  assert.throws(
    () =>
      prepareBackup({
        ...payload,
        collections: [{ id: saved.id, name: "Loop", parent_id: saved.id }],
      }),
    /cycle/,
  );
});

test("scheduled worker filters newly published papers and processes all alert sources with canonical IDs", async () => {
  const attempts: any[] = [];
  const seen = new Set();
  const rows: Record<string, unknown[]> = {
    user_preferences: [
      {
        user_id: "user",
        notifications_enabled: true,
        notifications_since: "2026-11-12T00:00:00Z",
      },
    ],
    research_follows: [
      {
        id: "a",
        kind: "author",
        provider_id: "A12",
        label: "Smith",
        created_at: "2026-11-11T00:00:00Z",
      },
      {
        id: "s",
        kind: "journal",
        provider_id: "S34",
        label: "Journal",
        created_at: "2026-11-11T00:00:00Z",
      },
    ],
    saved_searches: [
      {
        id: "b",
        name: "Genetics",
        query: { kind: "topic", q: "genetics" },
        created_at: "2026-11-13T00:00:00Z",
      },
      {
        id: "c",
        name: "Evolution",
        query: { kind: "search", q: "evolution" },
        created_at: "2026-11-13T00:00:00Z",
      },
    ],
  };
  const db = {
    from(table: string) {
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        limit: () => Promise.resolve({ data: rows[table], error: null }),
      };
      return builder;
    },
    async rpc(_name: string, request: any) {
      attempts.push(request);
      const fresh = !seen.has(request.keys[0]);
      seen.add(request.keys[0]);
      return { data: fresh, error: null };
    },
  } as unknown as SupabaseClient;
  const result = await generateNotifications(
    db,
    {
      name: "mock",
      async search() {
        return {
          papers: [
            paper,
            {
              ...paper,
              doi: "10.1234/old",
              pmid: "43",
              published: "2020-01-01",
            },
          ],
        };
      },
    },
    new Date("2026-11-16T12:00:00Z"),
  );
  assert.deepEqual(result, { inserted: 1, failures: 0 });
  assert.deepEqual(
    attempts.map((item) => item.reason),
    [
      "Followed author: Smith",
      "Followed journal: Journal",
      "Followed topic: Genetics",
      "Saved search: Evolution",
    ],
  );
  assert.ok(
    attempts.every(
      (item) =>
        item.keys.includes("doi:10.1234/example") &&
        item.keys.includes("pmid:42"),
    ),
  );
});
