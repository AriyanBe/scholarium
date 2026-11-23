import assert from "node:assert/strict";
import { test } from "node:test";
import { paperSchema } from "../packages/shared-types/src/index.js";
import type { SavedPaper } from "../packages/shared-types/src/web.js";
import {
  defaultLibraryFilter,
  filterLibrary,
  libraryIndex,
  readSavedViews,
} from "../apps/research/lib/smart-collections.js";

function paper(id: number, options: Partial<SavedPaper> = {}): SavedPaper {
  const doi = "10.1234/example-" + id;
  return {
    id: String(id),
    user_id: "owner",
    paper_id: "doi:" + doi,
    metadata: paperSchema.parse({
      id: "provider:" + id,
      title: "Example " + id,
      authors: [],
      published: null,
      doi,
      pmid: null,
      kind: "article",
      openAccess: false,
      sources: [],
      citations: id === 2 ? 100 : null,
    }),
    status: "to_read",
    note: "",
    tags: [],
    favorite: false,
    revision: 1,
    ...options,
  };
}

test("smart collections combine saved records with existing progress, notes, and project links", () => {
  const now = Date.parse("2026-11-16");
  const papers = [
    paper(1),
    paper(2),
    paper(3, { tags: ["Review", "Science"] }),
    paper(4, { note: "Methods" }),
    paper(5),
  ];
  const index = libraryIndex(
    [
      {
        paper_id: "provider:2",
        completed: false,
        mode: "pdf",
        fraction: 0,
        updated_at: "2026-11-15",
      },
      {
        paper_id: "doi:10.1234/example-3",
        completed: true,
        mode: "full",
        fraction: 1,
        updated_at: "2026-11-11",
      },
      {
        paper_id: "doi:10.1234/example-5",
        completed: true,
        mode: "pdf",
        fraction: 1,
        updated_at: "2026-09-01",
      },
    ],
    [{ paper_id: "provider:1" }],
    [
      { project_id: "project", saved_paper_id: "1", collection_id: null },
      { project_id: "project", saved_paper_id: null, collection_id: "folder" },
    ],
    [{ collection_id: "folder", saved_paper_id: "3" }],
  );
  const results = (mode: typeof defaultLibraryFilter.mode) =>
    filterLibrary(
      papers,
      { ...defaultLibraryFilter, mode, project: "project" },
      index,
      now,
    ).map(({ id }) => id);
  assert.deepEqual(results("unread"), ["1", "4"]);
  assert.deepEqual(results("reading"), ["2"]);
  assert.deepEqual(results("completed"), ["3"]);
  assert.deepEqual(results("notes"), ["1", "4"]);
  assert.deepEqual(results("cited"), ["2"]);
  assert.deepEqual(results("review"), ["3"]);
  assert.deepEqual(results("project"), ["1", "3"]);
  assert.deepEqual(
    filterLibrary(
      papers,
      { ...defaultLibraryFilter, query: "science", folder: "folder" },
      index,
    ).map(({ id }) => id),
    ["3"],
  );
});

test("saved library views validate nested filters and discard corrupted records", () => {
  const valid = {
    id: "01cccb45-0ba7-4646-aa14-4bf23a62ea03",
    name: "In progress",
    filter: defaultLibraryFilter,
  };
  assert.deepEqual(
    readSavedViews([
      valid,
      { ...valid, name: "" },
      { ...valid, filter: { ...defaultLibraryFilter, mode: "unknown" } },
      null,
    ]),
    [valid],
  );
  assert.deepEqual(readSavedViews({ saved: true }), []);
});
