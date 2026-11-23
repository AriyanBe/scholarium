# Research intelligence workspace

## Local and staging setup

Install the existing workspace dependencies, start Supabase, and apply migrations in order through `20261116182453_research_intelligence.sql`. The migration extends the existing private project entries with graph and comparison snapshots and adds a partial index for browsing them. The owner foreign key and existing onboarding RLS policy also cover the new entry kinds. Each snapshot has a versioned document contract and a 192 KB database limit. Project duplication copies snapshots with the other private entries.

Run the API and research app with the usual environment files. The graph uses OpenAlex and honors the existing server-only `OPENALEX_API_KEY` setting. Comparison uses the existing publication metadata providers and the Europe PMC open-access structured full-text adapter. No new package is required.

For an application rollback, retain the additive migration and the existing private research entries. A build that predates snapshots lacks the snapshot viewer. To reverse the schema itself, first export or back up graph and comparison snapshots, account for any rows larger than the old limit, and use a reviewed staging migration. Removing the accepted kinds while snapshots exist would fail the restored constraint.

## Knowledge graph

Open the graph from Discover, Library, a paper in the reader, or an owned project's Research snapshots area. Start from a DOI, OpenAlex work ID, PMID, or PMCID, or map one page of saved or project papers. Choose a node in the list or on the canvas. Explore authors, coauthors, topics, cited references, citing papers, and related works. Open a paper in the existing reader, or find it by title or identifier in the graph.

OpenAlex references and citing filters determine directed citation edges. Similarity is labeled as an OpenAlex recommendation. Coauthorship edges record the shared paper, and library or project membership edges record where a paper is saved. A shortest path follows visible directed citation edges. Missing records, provider limits, and unloaded pages can hide existing paths. [OpenAlex citations](https://help.openalex.org/data/works/citations/) · [OpenAlex work attributes](https://help.openalex.org/data/works/attributes/)

Expansion is explicit and limited to 12 papers per response, five pages per relationship, and 80 nodes or 200 edges in the workspace. Public provider results use an expiring cache, and uncached graph requests have a concurrency limit. Private library and project selections are fetched as the caller and kept outside this cache. Saved graph snapshots include the nodes, relationships, filters, selected node, and citation path endpoints. The canvas camera starts at its default position on reopening.

## Paper comparison

Select two to ten distinct papers from the library, an owned project, or a scholarly identifier. Publication metadata appears alongside eight evidence fields. Explicitly labeled abstract sections and open structured full-text sections produce short excerpts with source links and locators. Blank fields remain available for manual entry. Editing a cell requires an HTTPS source and its location and labels the row as the researcher's contribution.

Wording flags compare explicit directions and shared terms in published result or conclusion excerpts. Review them alongside the cited passages and the study populations and methods. Save your observations, export Markdown or CSV, or save a private project snapshot. CSV export quotes fields and neutralizes text that begins with a spreadsheet formula prefix.

## Authorization and performance

The API verifies the bearer session and completed onboarding. Project reads and writes require caller ownership. Database operations use the caller's Supabase token, with RLS and the composite owner foreign key enforcing isolation at the data boundary. Public metadata requests target fixed scholarly hosts. Source links are HTTPS and are opened as links. Comparison persists bounded excerpts or researcher entries only after an explicit snapshot save.

Graph and comparison rendering is bounded. Library and snapshot lists are paginated. Comparison evidence is fetched only when adding a paper, and obsolete browser requests are aborted. Project artifacts are stored separately within project entries at the presentation layer, so the ordinary project activity query does not fetch their JSON. Shared projects and legacy scripts can continue to use the existing library and project models.

## Manual QA

1. Complete onboarding with a disposable local account. Open the graph for a known publication, expand references, and check arrow direction and the source labels. Follow a linked paper into the reader.
2. Generate a library or project membership graph. Check filter behavior, zoom, drag, reset, and the keyboard node list. Try a directed path and reverse the endpoints.
3. Add two distinct papers to a comparison. Check an unavailable evidence field, add a sourced researcher entry, and download CSV and Markdown.
4. Save both workspaces to an owned project and reopen the snapshots from Research snapshots. Check a second account cannot read or write them.
5. Review a narrow mobile layout, all themes, and keyboard focus order. Exercise provider outages, rate limits, incomplete metadata, and larger project lists before staging release.

## Remaining phases

The evidence-grounded assistant, systematic review, notebook, expanded recommendations, version tracking, dataset explorer, public profiles, and manuscript editor remain later phases. This release requires no AI model or credentials and does not send notes or project material to a model provider.

## Local verification and code map

The local production browser expanded live OpenAlex references with the keyboard, selected and restored a directed citation path, and opened a cited paper in the existing reader. It also loaded a two-paper project comparison, added a sourced manual entry when a provider request failed, downloaded CSV, and restored the comparison and its source link from the project.

Three synthetic local Auth accounts exercised save and read through Fastify and PostgREST. The owner completed the round trip. A different completed account was denied, and incomplete onboarding blocked the protected endpoint. A full WCAG audit, extended browser coverage across themes, high-volume projects, and hosted staging remain open.

- Web entry points are `apps/research/app/(workspace)/graph` and `apps/research/app/(workspace)/compare`. Their components live under `apps/research/components`, with navigation from Discover, the Library, the reader, and the project dashboard.
- The API lives in `services/api/src/intelligence.ts`, with OpenAlex requests in `packages/source-adapters/src/research-graph.ts` and shared contracts in `packages/shared-types/src/intelligence.ts`.
- Regression coverage lives in `tests/intelligence.test.ts` and `tests/database.test.ts`.
