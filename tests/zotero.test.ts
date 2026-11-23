import assert from "node:assert/strict";
import { test } from "node:test";
import { paperSchema } from "../packages/shared-types/src/index.js";
import { Zotero } from "../services/api/src/zotero.js";

test("Zotero does not duplicate concurrent DOI saves and rejects stale collection updates", async () => {
  const originalFetch = globalThis.fetch;
  const paper = paperSchema.parse({
    id: "fixture",
    title: "Synthetic test record",
    authors: [],
    published: null,
    doi: "10.1234/fixture",
    pmid: null,
    kind: "article",
    openAccess: false,
    sources: [],
  });
  const client = new Zotero("zotero-fixture", "123");
  let creates = 0;
  let updates = 0;
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://api.zotero.org");
    assert.equal(options?.redirect, "error");
    const headers = new Headers(options?.headers);
    assert.equal(headers.get("Zotero-API-Key"), "zotero-fixture");
    if (options?.method === "POST") {
      creates += 1;
      assert.ok(headers.get("Zotero-Write-Token"));
      assert.equal(JSON.parse(String(options.body))[0].DOI, paper.doi);
      return Response.json({ success: { "0": "ABCD1234" }, failed: {} });
    }
    if (options?.method === "PATCH") {
      updates += 1;
      assert.equal(headers.get("If-Unmodified-Since-Version"), "4");
      assert.deepEqual(JSON.parse(String(options.body)).collections, [
        "OLDCOL01",
        "NEWCOL01",
      ]);
      return new Response(null, { status: 412 });
    }
    assert.equal(url.searchParams.get("q"), paper.doi);
    return Response.json(
      creates
        ? [
            {
              key: "ABCD1234",
              version: 4,
              data: {
                DOI: "https://doi.org/10.1234/FIXTURE",
                collections: ["OLDCOL01"],
              },
            },
          ]
        : [],
    );
  };
  try {
    const [, second] = await Promise.all([
      client.create(paper, "first-write-token"),
      client.create(paper, "second-write-token"),
    ]);
    assert.equal(creates, 1);
    assert.equal(second.duplicate, true);
    await assert.rejects(
      client.create(paper, "third-write-token", "NEWCOL01"),
      { statusCode: 409, message: /changed elsewhere/ },
    );
    assert.equal(creates, 1);
    assert.equal(updates, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
