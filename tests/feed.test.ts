import type { Paper } from "../packages/shared-types/src/index.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  paperSchema,
  type SourceAdapter,
} from "../packages/shared-types/src/index.js";
import { buildApp } from "./api-harness.js";

test("feed pages personalized metadata and deduplicates followed works without exposing saved references", async () => {
  const base = "https://local-supabase.example.test";
  const savedFetch = globalThis.fetch;
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  process.env.SUPABASE_URL = base;
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_feed_fixture";
  const owner = "11111111-1111-4111-8111-111111111111";
  const makePaper = (
    id: number,
    title = "Genomics study " + id,
    retracted = false,
  ) =>
    paperSchema.parse({
      id: "fixture:" + id,
      title,
      authors: [],
      published: null,
      doi: "10.1234/paper-" + id,
      pmid: null,
      kind: "article",
      openAccess: false,
      sources: [],
      retracted,
    });
  let providerCalls = 0;
  const source: SourceAdapter = {
    name: "openalex",
    async search(options) {
      providerCalls++;
      if (options.publishedTo) {
        assert.equal(options.sort, "publication_date:desc");
        return {
          papers: Array.from({ length: 23 }, (_, i) => ({
            ...makePaper(i),
            kind: options.articleKind ?? "article",
            published: options.publishedTo!,
          })),
        };
      }
      if (options.authorIds) {
        assert.deepEqual(options.authorIds, ["A123"]);
        return { papers: [makePaper(98, "Protein crystallography")] };
      }
      if (options.sourceIds) {
        assert.deepEqual(options.sourceIds, ["S123"]);
        return { papers: [makePaper(98, "Protein crystallography")] };
      }
      assert.equal(options.query, "Genomics");
      return {
        papers: [
          ...Array.from({ length: 20 }, (_, id) => makePaper(id)),
          makePaper(99, "A new algorithm"),
          makePaper(90, "Genomics withdrawn article", true),
        ],
      };
    },
  };
  const other: SourceAdapter = {
    name: "pubmed",
    async search() {
      providerCalls++;
      return { papers: [makePaper(19), makePaper(20), makePaper(21)] };
    },
  };
  const outage: SourceAdapter = {
    name: "crossref",
    async search() {
      throw Error("provider private details");
    },
  };
  globalThis.fetch = async (request) => {
    const url = new URL(String(request));
    assert.equal(url.origin, base);
    if (url.pathname.endsWith("/auth/v1/user"))
      return Response.json({ id: owner });
    if (url.pathname.endsWith("/profile_onboarding_status"))
      return Response.json({
        complete: true,
        displayName: "Local fixture",
        interests: ["Genomics"],
      });
    assert.equal(url.searchParams.get("user_id"), "eq." + owner);
    if (url.pathname.endsWith("/user_preferences"))
      return Response.json({ interests: ["Genomics"], journals: [] });
    if (url.pathname.endsWith("/research_follows"))
      return Response.json([
        { kind: "author", provider_id: "A123" },
        { kind: "journal", provider_id: "S123" },
      ]);
    if (url.pathname.endsWith("/saved_papers"))
      return Response.json([{ paper_id: "doi:10.1234/paper-5" }]);
    throw Error("Unexpected database call");
  };
  const app = await buildApp([source, other, outage]);
  try {
    const headers = { authorization: "Bearer fixture-token" };
    const first = await app.inject({ url: "/v1/feed", headers });
    assert.equal(first.statusCode, 200);
    const { papers, nextPage, warnings } = first.json<{
      papers: (Paper & { reasons: string[] })[];
      nextPage: number | null;
      warnings: string[];
    }>();
    assert.equal(papers.length, 20);
    assert.equal(nextPage, 2);
    assert.deepEqual(warnings, ["crossref is unavailable"]);
    assert.deepEqual(papers[0]!.reasons, [
      "From a followed journal",
      "Published by an author you follow",
    ]);
    const second = (
      await app.inject({ url: "/v1/feed?page=2", headers })
    ).json<{ papers: Paper[]; nextPage: number | null }>();
    assert.equal(second.nextPage, null);
    const ids = [...papers, ...second.papers].map((paper) => paper.id);
    assert.equal(ids.length, new Set(ids).size);
    for (const id of [5, 90, 99]) assert.ok(!ids.includes("fixture:" + id));
    assert.equal(providerCalls, 4);
    for (const [category, kind] of [
      ["latest", "article"],
      ["reviews", "review"],
      ["preprints", "preprint"],
    ]) {
      const read = async (page: number) => {
        const response = await app.inject({
          url: `/v1/feed?category=${category}&page=${page}`,
          headers,
        });
        assert.equal(response.statusCode, 200);
        return response.json<{ papers: Paper[]; nextPage: number | null }>();
      };
      const first = await read(1),
        second = await read(2);
      assert.equal(first.nextPage, 2);
      assert.equal(second.nextPage, null);
      assert.equal(first.papers.length, 20);
      assert.equal(second.papers.length, 3);
      assert.ok(
        [...first.papers, ...second.papers].every((p) => p.kind === kind),
      );
    }
  } finally {
    await app.close();
    globalThis.fetch = savedFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = previousKey;
  }
});
