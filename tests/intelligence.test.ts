import test from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "./api-harness.js";
import { comparisonEvidenceFor, toComparisonPaper } from "../services/api/src/intelligence.js";
import {
  graphPaperRef,
  openAlexGraph,
  workDetails,
} from "../packages/source-adapters/src/research-graph.js";
import {
  comparisonDocument,
  graphEdge,
  graphLimits,
  graphView,
  researchArtifact,
  type GraphView,
} from "../packages/shared-types/src/intelligence.js";
import { paperSchema } from "../packages/shared-types/src/index.js";
import {
  exportComparison,
  filterGraph,
  mergeGraph,
  shortestCitationPath,
} from "../apps/research/lib/intelligence.js";
import { paperHref } from "../apps/research/lib/reader-tabs.js";

test("saved graphs normalize previous product source labels without changing node references", () => {
  for (const scope of ["project", "library"]) {
    const edge = { from: "scope:" + scope, to: "W1", kind: "membership", source: "Scholarium " + scope };
    assert.deepEqual(graphEdge.parse({ ...edge, source: "Researcher " + scope }), edge);
    assert.deepEqual(graphEdge.parse(edge), edge);
  }
});

const root = {
  id: "W1",
  kind: "paper",
  label: "Study One",
  ref: "doi:10.1234/one",
  year: 2024,
  discipline: "Medicine",
} as const;
const node = (id: string, ref = "https://openalex.org/" + id) => ({
  id,
  ref,
  label: id,
  kind: "paper" as const,
});
const edge = (
  from: string,
  to: string,
  kind: "cites" | "related" = "cites",
) => ({ from, to, kind, source: "OpenAlex" as const });
const study = paperSchema.parse({
  id: "https://openalex.org/W1",
  doi: "10.1234/one",
  kind: "article",
  title: "Study One",
  published: "2024",
  pmid: null,
  authors: ["Example Researcher"],
  openAccess: true,
  sources: [],
  abstract:
    "Objective: Assess variation in the response. Methods: Used a blinded laboratory assay. Results: Observed substantial variation.",
});

test("OpenAlex graph builds only provider-supported authorship, coauthorship and topic edges", () => {
  const result = workDetails({
    id: "https://openalex.org/W1",
    title: "Study One",
    primary_topic: { id: "https://openalex.org/T2", display_name: "Genomics" },
    authorships: [
      { author: { id: "https://openalex.org/A1", display_name: "Author One" } },
      { author: { id: "https://openalex.org/A1", display_name: "Author One" } },
      { author: { id: "https://openalex.org/A2", display_name: "Author Two" } },
      { author: null },
    ],
  });
  assert.equal(result.nodes.length, 4);
  assert.deepEqual(
    result.edges.map((item) => [item.from, item.to, item.kind]),
    [
      ["A1", "W1", "author"],
      ["A2", "W1", "author"],
      ["A1", "A2", "coauthor"],
      ["W1", "T2", "topic"],
    ],
  );
  assert.equal(graphPaperRef("http://127.0.0.1/private"), null);
  assert.equal(graphPaperRef("https://doi.org/10.1234/ONE"), "doi:10.1234/one");
});

test("mocked OpenAlex expands bounded reference pages, citation direction and similarity independently", async () => {
  const originalFetch = globalThis.fetch;
  const ids = Array.from({ length: 15 }, (_, index) => "W" + (index + 2));
  const requests: URL[] = [];
  globalThis.fetch = async (request) => {
    const url = new URL(String(request));
    requests.push(url);
    assert.equal(url.origin, "https://api.openalex.org");
    if (url.pathname === "/works/W1")
      return Response.json({
        id: "https://openalex.org/W1",
        title: "Root",
        referenced_works: [...ids, "W2"],
        related_works: ["W20"],
      });
    const filter = url.searchParams.get("filter") ?? "";
    const selected = filter.startsWith("cites:")
      ? ["W21"]
      : filter.slice("ids.openalex:".length).split("|");
    const records = selected
      .filter((id) => id !== "W3")
      .map((id) => ({ id: "https://openalex.org/" + id, title: id }));
    return Response.json({ results: records, meta: { count: records.length } });
  };
  try {
    const references = await openAlexGraph("W1", "references", 1);
    assert.equal(references?.nextPage, 2);
    assert.match(references?.warnings[0] ?? "", /neighbors/);
    assert.deepEqual(references?.edges[0], edge("W1", "W2"));
    assert.ok(!references?.edges.some((entry) => entry.to === "W3"));
    assert.deepEqual((await openAlexGraph("W1", "citing", 1))?.edges, [
      edge("W21", "W1"),
    ]);
    assert.deepEqual((await openAlexGraph("W1", "related", 1))?.edges, [
      edge("W1", "W20", "related"),
    ]);
    assert.equal(
      requests
        .filter((url) => url.pathname === "/works")[0]
        ?.searchParams.get("per-page"),
      "12",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("graph merging preserves canonical references, endpoint integrity, navigation and expansion limits", () => {
  const basis: GraphView = { root: root.id, nodes: [root], edges: [] };
  const incoming = Array.from({ length: 150 }, (_, index) =>
    node("W" + (index + 3)),
  );
  const merged = mergeGraph(basis, {
    root: "W2",
    nodes: [node("W2", root.ref), ...incoming],
    edges: incoming.map(({ id }) => edge("W2", id)),
  });
  assert.equal(merged.nodes.length, graphLimits.nodes);
  assert.equal(merged.edges.length, graphLimits.nodes - 1);
  assert.equal(merged.nodes.filter(({ ref }) => ref === root.ref).length, 1);
  assert.equal(merged.edges[0]?.from, root.id);
  assert.equal(graphView.safeParse(merged).success, true);
  assert.equal(paperHref(root.ref), "/reader?ref=doi%3A10.1234%2Fone");
});

test("shortest directed citation path ignores similarity and respects visible edges", () => {
  const graph: GraphView = {
    root: root.id,
    nodes: [root, node("W2"), { ...node("W3"), year: 2020 }],
    edges: [edge("W1", "W3", "related"), edge("W1", "W2"), edge("W2", "W3")],
  };
  assert.deepEqual(shortestCitationPath(graph, "W1", "W3"), ["W1", "W2", "W3"]);
  assert.equal(shortestCitationPath(graph, "W3", "W1"), null);
  const filtered = filterGraph(graph, {
    relationship: "cites",
    discipline: "Medicine",
    search: "",
    year: "2024",
  });
  assert.deepEqual(filtered.edges, []);
  assert.equal(shortestCitationPath(filtered, "W1", "W3"), null);
});

test("comparison evidence preserves source locators and leaves unknown fields blank", () => {
  const result = comparisonEvidenceFor(study, {
    available: true,
    source: "https://europepmc.org/articles/PMC123",
    license: "CC BY",
    sections: [
      {
        heading: "Limitations",
        paragraphs: ["Sampling covered one facility."],
      },
    ],
  });
  assert.equal(
    result.column.cells.find(({ field }) => field === "methods")?.source.kind,
    "abstract",
  );
  assert.ok(!result.column.cells.some(({ field }) => field === "hypothesis"));
  assert.deepEqual(
    result.column.cells.find(({ field }) => field === "limitations"),
    {
      field: "limitations",
      text: "Sampling covered one facility.",
      origin: "source excerpt",
      source: {
        url: "https://europepmc.org/articles/PMC123",
        locator: "Section 1 · Limitations · paragraph 1",
        kind: "full text",
      },
    },
  );
  assert.equal(
    comparisonEvidenceFor(
      { ...study, abstract: "An unlabeled paragraph." },
      null,
    ).column.cells.length,
    0,
  );
});

test("comparison rejects duplicate columns and unsafe sources and exports missing fields and formula-safe CSV", () => {
  const first = comparisonEvidenceFor(study, null).column;
  const second = {
    paper: toComparisonPaper({ ...study, title: "=1+2", doi: "10.1234/two" }),
    cells: [],
  };
  const data = comparisonDocument.parse({
    columns: [first, second],
    observations: "@unverified",
  });
  assert.match(exportComparison(data, "csv"), /"'=1\+2"/);
  assert.match(exportComparison(data, "csv"), /"'@unverified"/);
  assert.match(
    exportComparison(data, "markdown"),
    /Abstract · Methods <https:\/\/doi\.org\/10\.1234\/one>/,
  );
  assert.match(exportComparison(data, "markdown"), /Evidence unavailable/);
  assert.equal(
    comparisonDocument.safeParse({ ...data, columns: [first, first] }).success,
    false,
  );
  assert.equal(
    researchArtifact.safeParse({
      version: 1,
      kind: "comparison",
      comparison: {
        ...data,
        columns: [
          {
            ...first,
            cells: [
              {
                ...first.cells[0],
                source: {
                  kind: "user source",
                  locator: "Page 1",
                  url: "https://example.com@evil.example",
                },
              },
            ],
          },
          second,
        ],
      },
    }).success,
    false,
  );
});

test("research graph, comparison evidence and saved artifacts require authenticated workspace access", async () => {
  const app = await buildApp([]);
  try {
    for (const url of [
      "/v1/research-graph?ref=W1",
      "/v1/comparison-evidence?ref=W1",
      "/v1/research-papers",
      "/v1/research-artifact",
    ])
      assert.equal((await app.inject(url)).statusCode, 401);
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/v1/research-artifact",
          payload: {},
        })
      ).statusCode,
      401,
    );
  } finally {
    await app.close();
  }
});
