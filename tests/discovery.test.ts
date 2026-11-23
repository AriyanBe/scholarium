import { test } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { paperSchema } from "../packages/shared-types/src/index.js";
import {
  authorConnections,
  hybridRanking,
  registerDiscovery,
  trendingRanking,
} from "../services/api/src/discovery.js";
import { publicationNotices } from "../packages/source-adapters/src/publication-status.js";
import { scanPublicationAlerts } from "../services/ingestion/src/publication-alerts.js";
import type { SupabaseClient } from "@supabase/supabase-js";

const paper = (id: string, doi: string, date: string, citations = 1) =>
  paperSchema.parse({
    id,
    doi,
    published: date,
    citations,
    title: id,
    openAccess: true,
    kind: "article",
    pmid: null,
    authors: [],
    sources: [],
  });

test("hybrid ranking deduplicates and explains text and semantic contributions", () => {
  const shared = paper("a", "10.1010/shared", "2026-11-15");
  const lexical = paper("b", "10.1010/b", "2026-11-12");
  const semantic = paper("c", "10.1010/c", "2026-11-13");
  const ranked = hybridRanking(
    [lexical, shared],
    [semantic, { ...shared, id: "oa" }],
    "relevance",
  );
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0]!.doi, shared.doi);
  assert.deepEqual(ranked[0]!.reasons, [
    "Keyword match #2",
    "Semantic match #2 · OpenAlex",
  ]);
});

test("advanced search labels fallback and filters the lexical results without a semantic key", async () => {
  const original = process.env.OPENALEX_SEMANTIC_SEARCH;
  process.env.OPENALEX_SEMANTIC_SEARCH = "false";
  const app = Fastify();
  registerDiscovery(
    app,
    async () => {},
    async () => ({ papers: [], warnings: [] }),
    async (options) => {
      assert.equal(options.discipline, "27");
      assert.deepEqual(options.authorIds, ["A123"]);
      assert.equal(options.semantic, undefined);
      return {
        works: [
          {
            paper: paper("p", "10.1010/p", "2026-11-15"),
            field: "27",
            authors: [],
            topic: null,
          },
        ],
      };
    },
  );
  try {
    const response = await app.inject(
      "/v1/advanced-search?q=cell+signaling&mode=hybrid&discipline=27&authorId=A123",
    );
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().mode, "keyword");
    assert.equal(response.json().total, 1);
    assert.match(response.json().warnings[0], /disabled/);
  } finally {
    if (original === undefined) delete process.env.OPENALEX_SEMANTIC_SEARCH;
    else process.env.OPENALEX_SEMANTIC_SEARCH = original;
    await app.close();
  }
});

test("trending ages citation counts and author views keep persistent identities separate", () => {
  const newer = paper("a", "10.1010/new", "2026-11-15", 10);
  const older = paper("b", "10.1010/older", "2026-11-01", 14);
  assert.deepEqual(
    trendingRanking(
      [
        newer,
        older,
        {
          ...newer,
          id: "future",
          doi: "10.1010/future",
          published: "2026-11-17",
        },
        {
          ...newer,
          id: "retracted",
          doi: "10.1010/retracted",
          retracted: true,
        },
      ],
      29,
      Date.parse("2026-11-16"),
    ).map(({ id }) => id),
    ["a", "b"],
  );
  const result = authorConnections(
    [
      {
        paper: newer,
        field: "27",
        topic: "RNA",
        authors: [
          { id: "A1", name: "J. Smith" },
          { id: "A2", name: "J. Smith" },
          { id: "A3", name: "J. Smith" },
        ],
      },
    ],
    "A1",
  );
  assert.deepEqual(
    result.coauthors.map(({ id }) => id),
    ["A2", "A3"],
  );
});

test("publication notices require an exact target DOI and retain authoritative provenance", () => {
  const notices = publicationNotices("10.1010/target", {
    message: {
      items: [
        {
          DOI: "10.1010/correction",
          "update-to": [
            { DOI: "10.1010/TARGET", type: "erratum", source: "publisher" },
            {
              DOI: "10.1010/elsewhere",
              type: "retraction",
              source: "publisher",
            },
          ],
        },
        {
          DOI: "10.1010/retraction",
          "update-to": [
            {
              DOI: "10.1010/target",
              type: "retraction",
              source: "retraction-watch",
            },
          ],
        },
        {
          DOI: "10.1010/unverified",
          "update-to": [
            { DOI: "10.1010/target", type: "retraction", source: "unknown" },
          ],
        },
      ],
    },
  });
  assert.deepEqual(
    notices.map(({ type, source }) => [type, source]),
    [
      ["correction", "Publisher via Crossref"],
      ["retraction", "Retraction Watch via Crossref"],
    ],
  );
});

test("publication worker records citations during an outage in the notices provider and retries safely", async () => {
  const discovered = paper("work", "10.1010/citing", "2026-11-15");
  const keys = new Set<string>();
  const db = {
    rpc: async (name: string, args: { event_key?: string }) => {
      if (name === "monitored_publications")
        return {
          data: [
            {
              id: "1",
              owner: "owner",
              doi: "10.1010/target",
              citations: true,
              notices: true,
              since: "2026-11-12T00:00:00Z",
            },
          ],
          error: null,
        };
      const key = args.event_key!;
      const fresh = !keys.has(key);
      keys.add(key);
      return { data: fresh, error: null };
    },
  } as unknown as SupabaseClient;
  const providers = {
    citations: async () => [discovered, discovered],
    notices: async () => {
      throw Error("Provider unavailable");
    },
  };
  const time = new Date("2026-11-16");
  assert.deepEqual(await scanPublicationAlerts(db, time, providers), {
    inserted: 1,
    failures: 1,
  });
  assert.deepEqual(await scanPublicationAlerts(db, time, providers), {
    inserted: 0,
    failures: 1,
  });
});
