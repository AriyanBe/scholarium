import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePubMed } from "../packages/source-adapters/src/pubmed.js";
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
