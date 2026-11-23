import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildApp } from "./api-harness.js";
import {
  dashboard,
  searchWorkspace,
  workspacePattern,
} from "../services/api/src/workspace.js";
import {
  commandIndex,
  moveWidget,
  readLayout,
  widgetOrder,
} from "../apps/research/lib/workspace.js";

type Row = Record<string, unknown>;

function authorizedDatabase(
  tables: Record<string, Row[]>,
  failingTable?: string,
) {
  const queries: {
    table: string;
    filters: [string, unknown][];
    limit?: number;
  }[] = [];
  const client = {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const query: (typeof queries)[number] = { table, filters: [] };
      queries.push(query);
      const builder = {
        select() {
          return builder;
        },
        eq(key: string, value: unknown) {
          query.filters.push([key, value]);
          rows = rows.filter((row) => row[key] === value);
          return builder;
        },
        in(key: string, values: unknown[]) {
          rows = rows.filter((row) => values.includes(row[key]));
          return builder;
        },
        not(key: string) {
          rows = rows.filter((row) => row[key] != null);
          return builder;
        },
        is(key: string, value: unknown) {
          rows = rows.filter((row) => row[key] === value);
          return builder;
        },
        gte() {
          return builder;
        },
        order() {
          return builder;
        },
        limit(count: number, scope?: unknown) {
          if (!scope) {
            query.limit = count;
            rows = rows.slice(0, count);
          }
          return builder;
        },
        ilike(key: string, value: string) {
          if (key === "metadata->>title")
            rows = rows.filter((row) =>
              String((row.metadata as Row)?.title)
                .toLowerCase()
                .includes(value.slice(1, -1).toLowerCase()),
            );
          else
            rows = rows.filter((row) =>
              String(row[key])
                .toLowerCase()
                .includes(value.slice(1, -1).toLowerCase()),
            );
          return builder;
        },
        async maybeSingle() {
          return { data: rows[0] ?? null, error: null };
        },
        then(
          resolve: (result: {
            data: Row[] | null;
            error: Error | null;
          }) => void,
        ) {
          const failed = table === failingTable;
          resolve({
            data: failed ? null : rows,
            error: failed ? Error("private failure detail") : null,
          });
        },
      };
      return builder;
    },
  };
  return { db: client as unknown as SupabaseClient, queries };
}

test("workspace home respects the history preference and scopes personal rows", async () => {
  for (const enabled of [false, true]) {
    const { db, queries } = authorizedDatabase({
      user_preferences: [{ user_id: "owner", history_enabled: enabled }],
      reading_progress: [
        {
          user_id: "owner",
          paper_id: "pmid:12",
          paper: {},
          page: 2,
          mode: "pdf",
          completed: false,
          last_opened_at: "2026-11-16",
        },
        {
          user_id: "other",
          paper_id: "pmid:20",
          paper: {},
          page: 7,
          mode: "pdf",
          completed: false,
          last_opened_at: "2026-11-16",
        },
        {
          user_id: "owner",
          paper_id: "pmid:21",
          paper: {},
          page: 1,
          mode: "pdf",
          completed: true,
          last_opened_at: "2026-11-16",
        },
      ],
    });
    const result = await dashboard(db, "owner");
    assert.equal(result.historyEnabled, enabled);
    assert.equal(
      queries.filter(({ table }) => table === "reading_progress").length,
      enabled ? 2 : 1,
    );
    assert.deepEqual(
      result.widgets.resume?.map(({ id, detail }) => [id, detail]),
      [["pmid:12", "PDF · Page 3"]],
    );
    assert.deepEqual(
      result.widgets.recent?.map(({ id }) => id),
      enabled ? ["pmid:12", "pmid:21"] : undefined,
    );
  }
});

test("workspace search bounds queries, preserves authorized partial results and handles filters", async () => {
  const { db, queries } = authorizedDatabase(
    {
      annotations: [
        {
          user_id: "owner",
          kind: "note",
          id: "mine",
          paper_id: "pmid:12",
          text: "Genomics note",
        },
        {
          user_id: "other",
          kind: "note",
          id: "private",
          paper_id: "pmid:13",
          text: "Genomics note",
        },
        {
          user_id: "owner",
          kind: "highlight",
          id: "highlight",
          paper_id: "pmid:12",
          text: "Genomics highlight",
        },
      ],
    },
    "project_shared_items",
  );
  const result = await searchWorkspace(db, "owner", "genomics", "notes");
  assert.deepEqual(Object.keys(result.groups), ["notes"]);
  assert.deepEqual(
    result.groups.notes?.map(({ id }) => id),
    ["mine"],
  );
  assert.deepEqual(result.unavailable, ["notes"]);
  assert.ok(queries.every((query) => query.limit === 8));
  assert.equal(workspacePattern(String.raw`5%_\x`), String.raw`%5\%\_\\x%`);
});

test("workspace endpoints require an authenticated session", async () => {
  const app = await buildApp([]);
  try {
    for (const url of ["/v1/workspace", "/v1/workspace-search?q=genomics"])
      assert.equal((await app.inject({ url })).statusCode, 401);
  } finally {
    await app.close();
  }
});

test("workspace layout rejects unknown widgets and palette navigation wraps", () => {
  const layout = readLayout({
    order: ["notes", "notes", "unknown"],
    hidden: ["resume", "resume", "unknown"],
  });
  assert.equal(layout.order[0], "notes");
  assert.equal(layout.order.length, widgetOrder.length);
  assert.deepEqual(layout.hidden, ["resume"]);
  assert.equal(moveWidget(layout, "notes", 1).order[1], "notes");
  assert.equal(moveWidget(layout, "notes", -1), layout);
  assert.equal(commandIndex(0, 3, -1), 2);
  assert.equal(commandIndex(2, 3, 1), 0);
  assert.equal(commandIndex(0, 0, 1), 0);
});
