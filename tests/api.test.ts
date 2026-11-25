import { test } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "./api-harness.js";
import type { SourceAdapter } from "../packages/shared-types/src/index.js";
const unavailable: SourceAdapter = {
  name: "unavailable",
  async search() {
    throw Error("secret-provider-token must never be exposed");
  },
};
test("partial provider failures are explicit and do not leak provider details", async () => {
  const app = await buildApp([unavailable]);
  try {
    const res = await app.inject({ url: "/v1/search?q=genomics" });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), {
      papers: [],
      warnings: ["unavailable is unavailable"],
    });
    assert.ok(!res.body.includes("secret-provider-token"));
  } finally {
    await app.close();
  }
});
test("search validates limits and does not accept empty queries", async () => {
  const app = await buildApp([]);
  try {
    for (const url of [
      "/v1/search?q=",
      "/v1/search?q=x&yearFrom=1",
      "/v1/search?q=x&openAccess=maybe",
    ])
      assert.equal((await app.inject({ url })).statusCode, 400);
  } finally {
    await app.close();
  }
});
test("private and destructive operations require a bearer session", async () => {
  const app = await buildApp([]);
  try {
    for (const [method, url] of [
      ["GET", "/v1/feed"],
      ["GET", "/v1/profile-identity?id=11111111-1111-4111-8111-111111111111"],
      ["GET", "/v1/pdf?doi=10.1371/journal.pone.0000308"],
      ["GET", "/v1/library-backup"],
      ["GET", "/v1/account/export"],
      ["DELETE", "/v1/account"],
      ["POST", "/v1/zotero/connect"],
      ["GET", "/v1/zotero/status"],
      ["GET", "/v1/zotero/collections"],
    ] as const) {
      const result = await app.inject({ method, url });
      assert.equal(result.statusCode, 401, `${method} ${url}`);
    }
  } finally {
    await app.close();
  }
});
test("invalid DOI access routes are rejected", async () => {
  const app = await buildApp([]);
  try {
    const res = await app.inject({
      url: "/v1/access?doi=https://evil.example",
    });
    assert.equal(res.statusCode, 400);
    for (const query of [
      "doi=bad",
      "doi=10.1234/x&url=https://example.com",
      "doi=10.1234/x&doi=10.1234/y",
    ])
      assert.equal(
        (await app.inject({ url: "/v1/pdf?" + query })).statusCode,
        400,
      );
  } finally {
    await app.close();
  }
});
test("security headers are present", async () => {
  const app = await buildApp([]);
  try {
    const res = await app.inject({ url: "/health" });
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.ok(res.headers["content-security-policy"]);
  } finally {
    await app.close();
  }
});
