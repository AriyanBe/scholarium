import { test } from "node:test";
import assert from "node:assert/strict";
import {
  articleSections,
  parseNews,
} from "../packages/source-adapters/src/reader.js";
import {
  canonicalPaperId,
  safeExternalURL,
} from "../packages/shared-types/src/web.js";
import { paperSchema } from "../packages/shared-types/src/index.js";
import { parsePubMed } from "../packages/source-adapters/src/pubmed.js";

test("scientific XML numeric entities retain Unicode characters", () => {
  assert.equal(
    articleSections(
      "<article><body><p>&#x3b2; &#946; &lt;5</p></body></article>",
    )[0]?.paragraphs[0],
    "β β <5",
  );
  assert.equal(
    parsePubMed(
      "<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID>1</PMID><Article><ArticleTitle>&#x3b2; cells</ArticleTitle></Article></MedlineCitation></PubmedArticle></PubmedArticleSet>",
    )[0]?.title,
    "β cells",
  );
});
test("reader retains section and mixed-content order without executing remote HTML", () => {
  const sections = articleSections(
    "<article><body><sec><title>Methods</title><p>Study of <italic>Tetrahymena</italic> and controls.</p><sec><title>Results</title><p>One &lt;script&gt; is text, not HTML.</p></sec><p>Final paragraph.</p></sec></body></article>",
  );
  assert.deepEqual(sections, [
    { heading: "Methods", paragraphs: ["Study of Tetrahymena and controls."] },
    { heading: "Results", paragraphs: ["One <script> is text, not HTML."] },
    { heading: "Methods", paragraphs: ["Final paragraph."] },
  ]);
});
test("reader cannot describe a missing body as available full text", () =>
  assert.deepEqual(
    articleSections(
      "<article><front><abstract><p>Only an abstract.</p></abstract></front></article>",
    ),
    [],
  ));
test("news feed rejects credential and off-domain destinations and strips markup", () => {
  const items = parseNews(
    "<rss><channel><item><title>Fixture headline</title><link>https://www.nih.gov/news-events/test</link><pubDate>2026-11-15</pubDate></item><item><title>Untrusted</title><link>https://evil.example/</link></item><item><title>Unsafe</title><link>javascript:alert(1)</link></item></channel></rss>",
  );
  assert.equal(items.length, 1);
  assert.equal(items[0]!.source, "National Institutes of Health");
});
test("library references are stable across provider record IDs", () => {
  const p = paperSchema.parse({
    id: "pubmed:123",
    title: "Test fixture",
    authors: [],
    published: null,
    doi: "10.1234/fixture",
    pmid: "123",
    kind: "article",
    openAccess: false,
    sources: [],
  });
  assert.equal(
    canonicalPaperId(p),
    canonicalPaperId({ ...p, id: "https://openalex.org/W123" }),
  );
  assert.equal(canonicalPaperId({ ...p, doi: null }), "pmid:123");
});
test("outbound links reject script URLs, insecure origins, and credentials", () => {
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,test",
    "http://example.org",
    "https://user:password@example.org",
  ])
    assert.equal(safeExternalURL(url), null);
  assert.equal(
    safeExternalURL("https://doi.org/10.1234/test"),
    "https://doi.org/10.1234/test",
  );
});
