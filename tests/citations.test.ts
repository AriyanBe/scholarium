import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bibliographyInput,
  citationImportInput,
  formatBibliography,
  parseCitations,
} from "../services/api/src/citations.js";

test("BibTeX and RIS preserve DOI and deduplicate exact identifiers", () => {
  const bib = parseCitations(
    citationImportInput.parse({
      format: "bibtex",
      source: `@article{one, title={RNA analysis}, author={Smith, Jane}, year={2024}, journal={Example Journal}, doi={10.1234/TEST}}
         @article{two, title={Another title}, doi={10.1234/test}}`,
    }),
  );
  assert.equal(bib.papers[0]?.id, "doi:10.1234/test");
  assert.deepEqual(bib.papers[0]?.authors, ["Jane Smith"]);
  assert.equal(bib.skipped, 1);
  const ris = parseCitations(
    citationImportInput.parse({
      format: "ris",
      source:
        "TY  - JOUR\nTI  - RNA analysis\nAU  - Smith, Jane\nDO  - 10.1234/test\nPY  - 2024\nER  -\n",
    }),
  );
  assert.equal(ris.papers[0]?.doi, bib.papers[0]?.doi);
  assert.equal(ris.papers[0]?.published, "2024");
  for (const style of ["apa", "vancouver"]) {
    const text = formatBibliography(
      bibliographyInput.parse({ style, papers: bib.papers }),
    );
    assert.match(text, /Smith/);
    assert.match(text, /RNA analysis/);
    assert.match(text, /2024/);
  }
});

test("manual citation identifiers are validated and local imports do not expand BibTeX macros", () => {
  const input = citationImportInput.parse({
    format: "manual",
    record: {
      title: "Registry entry",
      year: null,
      authors: [],
      pmcid: "pmc1234",
    },
  });
  assert.equal(parseCitations(input).papers[0]?.id, "pmcid:PMC1234");
  assert.throws(
    () =>
      parseCitations(
        citationImportInput.parse({
          format: "manual",
          record: {
            title: "Unsafe record",
            year: null,
            authors: [],
            url: "javascript:alert(1)",
          },
        }),
      ),
    /HTTPS/,
  );
  assert.throws(
    () =>
      parseCitations(
        citationImportInput.parse({
          format: "bibtex",
          source: "@string{name={value}}",
        }),
      ),
    /Expand BibTeX macros/,
  );
});
