# Provider contracts and scientific fidelity

Checked against official documentation during implementation, 2026-11-15 (America/Chicago).

| Provider | Implemented | Operational requirement |
| --- | --- | --- |
| [NCBI E-utilities](https://eutilities.github.io/site/API_Key/usageandkey/) | ESearch + EFetch XML, DOI/PMID, abstracts, publication type, retraction flag | Shared-IP quota must be coordinated before horizontal scaling. Default spacing is 400 ms. Configure contact and optional API key. Display NCBI disclaimer. |
| [OpenAlex](https://help.openalex.org/api/authentication/) | Works search, reconstructed abstract, source access links, preprint/retraction flags, citation counts | Optional configured API key; honor account credit limits and changing service terms. |
| [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api) | Works search, cursor, journal directory, DOI, citations, provenance | Contact email recommended. Metadata coverage varies. A license field alone is not considered proof of open access. |
| [Zotero v3](https://www.zotero.org/support/dev/web_api/v3/basics) | Scoped key validation, collections, create collection/reference, DOI duplicate lookup, conditional update connector | User key must authorize library read/write. API tokens are encrypted with user-bound AES-GCM. API response must confirm writes. No file uploads. |
| [Zotero writes](https://www.zotero.org/support/dev/web_api/v3/write_requests) | Write tokens for create retries; version preconditions for update | A 412 remains a conflict; do not fetch a newer version and overwrite automatically. |
| [Unpaywall](https://unpaywall.org/products/api) | Candidate OA URL lookup by DOI | Configure email and comply with terms; links remain unverified candidates. |

Search does not silently fall back to fixtures. Provider failure is visible in the response. The live smoke query was `Tetrahymena comparative genomics`, returning three records from each source. Crossref queries use explicit score ordering after a live test showed its default cursor ordering was unsuitable for search.

PubMed XML uses order-preserving parsing so inline species names stay in their original position. The abstract view is plain text: rich equations and structured JATS rendering remain unimplemented. Missing dates remain null; year-only or month-only dates retain their precision. Search accepts provider-reported dates without inventing day precision. PubMed dates and titles have dedicated regression tests.

Deduplication merges only shared DOI, PMID, or identical source IDs, including transitive bridges. A matching title alone is insufficient. Search preserves source links; ingestion preserves source-specific normalized payloads. Conflict display and raw original provider payload retention need further work before scientific provenance is considered complete.

Boolean search semantics differ among the providers. This version sends the query through each adapter; it does not claim a portable Boolean grammar or complete advanced-search support. No Google Scholar scraping is implemented.
