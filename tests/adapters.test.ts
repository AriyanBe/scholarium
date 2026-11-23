import { test } from "node:test";
import assert from "node:assert/strict";
import { resourceLinks } from "../packages/source-adapters/src/resources.js";
import { parsePubMed } from "../packages/source-adapters/src/pubmed.js";
import { PubMed } from "../packages/source-adapters/src/index.js";
test("PubMed preserves mixed-content order, scientific notation and real date precision", () => {
  const records = parsePubMed(
    `<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID>123</PMID><Article><ArticleTitle>Response of <i>Tetrahymena</i> to Ca<sup>2+</sup>.</ArticleTitle><Abstract><AbstractText>First <b>important</b> observation.</AbstractText></Abstract><Journal><Title>Fixture only</Title><JournalIssue><PubDate><Year>2025</Year><Month>Nov</Month><Day>17</Day></PubDate></JournalIssue></Journal><PublicationTypeList><PublicationType>Preprint</PublicationType></PublicationTypeList></Article></MedlineCitation><PubmedData><ArticleIdList><ArticleId IdType="doi">10.1234/fixture</ArticleId></ArticleIdList></PubmedData></PubmedArticle></PubmedArticleSet>`,
  );
  assert.equal(records[0]!.title, "Response of Tetrahymena to Ca2+.");
  assert.equal(records[0]!.abstract, "First important observation.");
  assert.equal(records[0]!.published, "2025-11-17");
  assert.equal(records[0]!.kind, "preprint");
});
test("missing PubMed date is not replaced with the current year", () => {
  const [p] = parsePubMed(
    "<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID>123</PMID><Article><ArticleTitle>Fixture</ArticleTitle></Article></MedlineCitation></PubmedArticle></PubmedArticleSet>",
  );
  assert.equal(p!.published, null);
});
test("PubMed forwards date ranges, handles throttling, preserves cursor order and exposes PMC separately from licensing", async () => {
  const original = globalThis.fetch;
  let searchCalls = 0;
  const xml = (pmid: string) =>
    `<PubmedArticle><MedlineCitation><PMID>${pmid}</PMID><Article><ArticleTitle>Fixture ${pmid}</ArticleTitle><ELocationID EIdType="doi">10.1234/fixture-${pmid}</ELocationID><PublicationTypeList><PublicationType>Retracted Publication</PublicationType></PublicationTypeList></Article></MedlineCitation><PubmedData><ArticleIdList><ArticleId IdType="pmc">PMC431</ArticleId></ArticleIdList></PubmedData></PubmedArticle>`;
  globalThis.fetch = async (input, options) => {
    const request = new URL(String(input));
    assert.equal(options?.redirect, "error");
    if (request.pathname.endsWith("/esearch.fcgi")) {
      assert.equal(request.searchParams.get("term"), "A OR B");
      assert.equal(request.searchParams.get("datetype"), "pdat");
      assert.equal(request.searchParams.get("mindate"), "2020/01/01");
      assert.equal(request.searchParams.get("retstart"), "2");
      if (++searchCalls === 1)
        return new Response(null, {
          status: 429,
          headers: { "retry-after": "0" },
        });
      return Response.json({
        esearchresult: { idlist: ["9", "5"], count: "5" },
      });
    }
    assert.equal(request.searchParams.get("id"), "9,5");
    return new Response(
      "<PubmedArticleSet>" + xml("5") + xml("9") + "</PubmedArticleSet>",
    );
  };
  try {
    const result = await new PubMed().search({
      query: "A OR B",
      yearFrom: 2020,
      cursor: "2",
      limit: 2,
    });
    assert.equal(searchCalls, 2);
    assert.equal(result.cursor, "4");
    assert.deepEqual(
      result.papers.map((paper) => paper.pmid),
      ["9", "5"],
    );
    assert.equal(result.papers[0]?.pmcid, "PMC431");
    assert.equal(result.papers[0]?.doi, "10.1234/fixture-9");
    assert.equal(result.papers[0]?.retracted, true);
    assert.equal(result.papers[0]?.openAccess, false);
    await assert.rejects(
      new PubMed().search({ query: "A", cursor: "10000" }),
      /cursor/,
    );
    globalThis.fetch = async () =>
      Response.json({ error: "API rate limit exceeded" });
    await assert.rejects(new PubMed().search({ query: "A" }));
  } finally {
    globalThis.fetch = original;
  }
});
test("resource discovery requires an exact relationship, merges DOI duplicates and ignores unsafe links", () => {
  const article = "10.1234/article";
  const data = resourceLinks(
    article,
    {
      message: {
        relation: {
          "is-supplemented-by": [
            { id: "10.1234/DATA", "id-type": "doi" },
            { id: "https://github.com/example/repo", "id-type": "uri" },
            { id: "https://user@example.org/private", "id-type": "uri" },
            { id: "javascript:alert(1)", "id-type": "uri" },
          ],
        },
      },
    },
    {
      data: [
        {
          attributes: {
            doi: "10.1234/data",
            types: { resourceTypeGeneral: "Dataset" },
            titles: [{ title: "Measured RNA abundance" }],
            relatedIdentifiers: [
              {
                relatedIdentifierType: "DOI",
                relatedIdentifier: "10.1234/ARTICLE",
                relationType: "IsSupplementTo",
              },
            ],
            rightsList: [{ rightsIdentifier: "cc-by-4.0" }],
          },
        },
        {
          attributes: {
            doi: "10.1234/wrong",
            relatedIdentifiers: [
              {
                relatedIdentifierType: "DOI",
                relatedIdentifier: "10.1234/article-more",
                relationType: "IsSupplementTo",
              },
            ],
          },
        },
      ],
    },
  );
  assert.deepEqual(
    data.resources.map(({ identifier, type, provider, license }) => [
      identifier,
      type,
      provider,
      license,
    ]),
    [
      ["10.1234/data", "Dataset", "DataCite", "cc-by-4.0"],
      ["https://github.com/example/repo", "Code", "Crossref", null],
    ],
  );
  assert.equal(resourceLinks(article, null, undefined).warnings.length, 1);
});
