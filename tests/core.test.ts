import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  normalizeDOI,
  normalizePMID,
  deduplicate,
  rank,
  citation,
  type Paper,
} from "../packages/shared-types/src/index.js";
import { seal, unseal, httpsURL } from "../services/api/src/security.js";
const paper = (overrides: Partial<Paper> = {}): Paper => ({
  id: "fixture:a",
  title: "Genomics fixture",
  authors: ["Example Author"],
  abstract: "Synthetic test fixture only",
  journal: "Fixture journal",
  published: "2026-01-01",
  doi: null,
  pmid: null,
  kind: "article",
  openAccess: false,
  retracted: false,
  citations: null,
  sources: [],
  access: [],
  ...overrides,
});
test("normalizes identifiers without inventing them", () => {
  assert.equal(normalizeDOI(" HTTPS://doi.org/10.1234/ABC "), "10.1234/abc");
  assert.equal(normalizeDOI("not-a-doi"), null);
  assert.equal(normalizePMID("00123"), "123");
  assert.equal(normalizePMID("NaN"), null);
});
test("deduplication joins transitive DOI/PMID identities and preserves provenance", () => {
  const a = paper({ id: "a", doi: "10.1234/a" }),
    b = paper({ id: "b", pmid: "123" }),
    c = paper({ id: "c", doi: "10.1234/a", pmid: "123", retracted: true });
  const merged = deduplicate([a, b, c]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]!.pmid, "123");
  assert.equal(merged[0]!.retracted, true);
});
test("same title alone never merges records", () => {
  assert.equal(deduplicate([paper(), paper({ id: "different" })]).length, 2);
});
test("ranking is explainable, deterministic and excludes future recency bonuses", () => {
  const results = rank(
    [
      paper({ id: "future", published: "2099-01-01" }),
      paper({ id: "recent", published: "2026-01-20" }),
    ],
    { interests: ["genomics"], journals: [], behavioral: false },
    Date.parse("2026-01-21"),
  );
  assert.equal(results[0]!.id, "recent");
  assert.deepEqual(results[0]!.reasons, [
    "Matches genomics",
    "Published in the last 30 days",
  ]);
  assert.equal(results[1]!.score, 4);
});
test("ranking distinguishes truthful follow evidence and complete topic words from unrelated recency", () => {
  const results = rank(
    [
      paper({ id: "author", title: "Machine learning", published: null }),
      paper({ id: "interest", title: "GENE editing", published: null }),
      paper({
        id: "recent",
        title: "General methods",
        published: "2026-01-20",
        citations: 10000,
      }),
    ],
    {
      interests: ["gene", "Gene"],
      journals: [],
      behavioral: false,
      followed: (p) => ({ author: p.id === "author", journal: false }),
    },
    Date.parse("2026-01-21"),
  );
  assert.deepEqual(
    results.map(({ id, personalized }) => [id, personalized]),
    [
      ["author", true],
      ["interest", true],
      ["recent", false],
    ],
  );
  assert.deepEqual(results[0]?.reasons, ["Published by an author you follow"]);
  assert.deepEqual(results[1]?.reasons, ["Matches gene"]);
});
test("citation export cannot inject an RIS record through title newlines", () => {
  assert.equal(
    citation(paper({ title: "Title\nER  -\nTY  - BOOK" }), "ris")
      .split("\n")
      .filter((x) => x === "ER  -").length,
    1,
  );
  assert.ok(citation(paper(), "bibtex").startsWith("@article{"));
});
test("integration encryption is authenticated and bound to the owning user", () => {
  const key = randomBytes(32).toString("base64");
  const cipher = seal("secret-key", "alice", key);
  assert.equal(unseal(cipher, "alice", key), "secret-key");
  assert.throws(() => unseal(cipher, "bob", key));
  const bytes = Buffer.from(cipher, "base64");
  bytes[15] = bytes[15]! ^ 1;
  assert.throws(() => unseal(bytes.toString("base64"), "alice", key));
});
test("access routes reject unsafe protocols and URL credentials", () => {
  assert.equal(httpsURL("javascript:alert(1)"), null);
  assert.equal(httpsURL("http://example.org"), null);
  assert.equal(httpsURL("https://user:password@example.org"), null);
  assert.equal(httpsURL("https://example.org/"), "https://example.org/");
});
