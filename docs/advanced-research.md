# Advanced research workspace

## Rollout

Scholarium uses the existing Next.js workspace, Fastify API, and Supabase Auth and RLS. The public landing site has no new features or dependencies. Use Node.js 22.12 or later for Citation.js.

Apply the existing migrations in order, followed by these three additions on staging before deploying the corresponding application and worker:

1. `20261116155724_research_projects.sql` creates private projects and links to the owner's library records.
2. `20261116161220_publication_alerts.sql` adds opt-in publication alert preferences and the worker routines.
3. `20261116161558_project_collaboration.sql` adds project membership, shared papers and notes, selected highlights, and comments.

On Supabase CLI 3, `supabase migration up` targets the local stack by default. Use the deployment team's reviewed migration workflow for remote environments. The policy audit uses a disposable PostgreSQL database created inside the local Supabase Docker container. Keep the additive schema in place for application rollback. Removing these tables would delete newly created project records.

Run the existing `npm run notifications:scan -- --watch` process with a backend-only Supabase secret. Publication alerts share this schedule and require both in-app notifications and the appropriate saved-paper preference. The worker reads only monitored DOI identities and opt-in flags. It checks up to 30 candidate citing works per paper over a 14-day window and up to 50 Crossref notice records per target. Metadata can be delayed, and a missing notice does not establish publication status. [Crossref Retraction Watch documentation](https://www.crossref.org/documentation/retrieve-metadata/retraction-watch/)

To offer hybrid search, set `OPENALEX_API_KEY` on the backend and opt in with `OPENALEX_SEMANTIC_SEARCH=true`. OpenAlex currently uses Qwen3-Embedding-0.6B on titles, abstracts, and venues. Scholarium combines the upstream rank with keyword rank. The provider manages the model and index. Hosted pgvector availability and resource limits were not verified, and this release needs no vector extension or local embedding pipeline. Searches remain bounded and fall back to keyword results when the feature is disabled or the provider fails. Check the provider quota before enabling it. [OpenAlex semantic search](https://help.openalex.org/api/semantic-search/)

## Scope and security

- The article reader exposes structured JATS bibliography markers and article-supplied figure, table and supplement metadata. Table previews are truncated. Figure previews require an explicit click and a declared HTTPS image on a supported provider host. Relative asset paths and unstructured PDF references are left to the source.
- Notes accept Markdown and fenced `math` blocks. HTML and remote note images are disabled. KaTeX limits expansion and runs with trust disabled. Drafts are scoped to the current account and paper in this browser. Saving creates a private annotation in Supabase. Shared notes use the same renderer.
- Projects link to the owner's existing saved papers and collections through composite foreign keys. Private project entries remain private. Sharing a paper from the reader copies whitelisted bibliographic fields into the project. Sharing a highlight copies up to 500 characters, the document fingerprint or structured source reference, the zero-based page, and the explicitly entered note. PDF bytes and annotation rectangles are outside the share.
- Invitees must be accepted, unblocked connections and accept in Scholarium. A viewer can read shared items. Editors can also post and edit shared notes and comment on shared highlights. Acting-user identity and roles are checked in the database. Only the owner can manage roles. Revocation hides shared rows and comments from the former member on subsequent database reads. Previously viewed content cannot be recalled.
- The owner can duplicate the private project and its links, archive it, and delete it with confirmation. Safe transfer is limited to one accepted collaborator and an empty private section. Shared items have update timestamps and revision checks in the UI. The timeline reflects current records and timestamps. An immutable activity log and shared collection folders remain open.
- Citation previews support 100 entries per BibTeX or RIS file, up to 64 KB. BibTeX macros and preambles must be expanded before importing. Project downloads cover directly linked papers and use the existing BibTeX and RIS export. Selected import previews can format APA or Vancouver text using Citation.js and available metadata. Personal Zotero actions continue through the existing integration. This release adds no automated Zotero synchronization.
- DataCite and Crossref discovery only uses registered relationships. Resource links are checked for HTTPS and embedded credentials before rendering. No associated files or code are fetched by the application server. [DataCite queries and filtering](https://support.datacite.org/docs/api-queries) · [Crossref relationships](https://www.crossref.org/documentation/schema-library/markup-guide-metadata-segments/relationships/)
- Trending uses age-adjusted indexed citations from a bounded candidate set. Author timelines page through exact persistent identifiers. Coauthor and topic summaries cover the current page. Search pagination covers the cached candidate batch. Full corpus pagination, historical trend snapshots, and complete author-topic histories remain open.

| Threat | Control |
| --- | --- |
| Guessed project, paper, or annotation IDs | RLS on projects and all child tables. Composite foreign keys bind private entries to the correct owner. Sharing routines resolve the source row under the caller's identity and whitelist copied fields. |
| Forged invitations or role escalation | Invitations are authenticated database records addressed to an existing connection. They carry no transferable token. Membership routines lock the project row, check the owner and target, and grant no direct membership writes. |
| Stale writes and partial operations | The project and shared-note UI submits the observed revision and reports conflicts. Duplication and transfer use database transactions. Notification uniqueness is enforced by an index and opt-in checked at insertion. |
| Malicious citations, notes, and links | Citation formats and uploaded lengths are bounded. Metadata and comments are escaped as text. Markdown rendering skips HTML and images. Provider queries use fixed HTTPS hosts, and resource destinations never trigger a server fetch. |
| Credential leakage and abuse | Registered private endpoints authenticate via the existing verified bearer flow. Server configuration stays outside the browser. Provider quotas, per-route request limits, bounded payloads and expiring caches limit request amplification. Distributed quotas and load testing remain staging work. |

## Code map

- Reader, notes, and document navigation live in `apps/research/components` in `reader.tsx`, `pdf-reader.tsx`, `article-citations.tsx`, `article-material.tsx`, and `reader-note.tsx`.
- Project and library workflows live in the Projects and Library routes, with `projects.tsx`, `project-team.tsx`, `project-share.tsx`, and `reference-manager.tsx`. The existing reader, library and shell wire these into the workspace.
- Scholarly data enrichment lives in `packages/source-adapters/src`, with public response types in `packages/shared-types/src`. The new Fastify modules are `services/api/src/citations.ts` and `services/api/src/discovery.ts`. The notification worker adds `services/ingestion/src/publication-alerts.ts`.
- Database coverage extends `tests/database.test.ts` and `supabase/tests/migration_audit.test.sql`. Citation, discovery and provider cases live in `tests/citations.test.ts`, `tests/discovery.test.ts`, `tests/adapters.test.ts`, and `tests/web-contracts.test.ts`.
- Added dependencies are React Markdown 10.1.0, KaTeX 0.19.1, and the Citation.js 0.9.0 core with the BibTeX, RIS and CSL plugins.

## Manual staging QA

1. In a known open-access article, use Tab to focus a bibliography marker, Enter to open its dialog, and Escape to return focus. Follow a document-outline link and expand a table preview.
2. Save a Markdown note and fenced math block. Switch reader tabs and themes. Check draft restoration, saved annotations, and PDF page and zoom restoration at desktop and mobile widths.
3. Create a private project. Link a saved paper and collection, create a milestone, mark it complete, duplicate the project, and download its paper bibliography. Import the same reference file twice and check what is skipped.
4. Test keyword and hybrid modes with and without a valid OpenAlex key. Check the author and journal identifier filters, a 7-day trending window, paging, and ORCID attribution.
5. Test the notification worker with staged opt-in accounts. Check that repeat scans preserve one event per paper and notice, opted-out users receive no alerts, and notices link to the source.
6. Use an owner, viewer, editor, and unrelated account. Verify invitation acceptance, viewer write denial, editor comment creation, revocation, and continued isolation of the personal library, notes, and PDFs.
7. Run a keyboard and assistive-technology review across themes. Test provider failures and large sparse collections. Confirm browser code contains no privileged configuration.

## Local validation

- TypeScript, ESLint, API and both Next.js production builds, and the working-tree secret scan passed. The production dependency audit reported zero vulnerabilities.
- The automated suite passed 44 tests. Embedded PostgreSQL and fresh Docker PostgreSQL verified migration replay. The policy audit passed 775 assertions, and the original RLS suite passed 11. PL/pgSQL lint reported no findings.
- The production browser verified project creation, saved-paper linkage, milestone completion, shared and private notes with Markdown and LaTeX, manual reference entry and APA formatting, automatic PDF page restoration, opening a live JATS citation with Enter and closing it with Escape, keyword fallback, live trending, and a live author timeline with an ORCID link.
- An isolated local Auth and PostgREST smoke test used three synthetic accounts for project invitations, viewer write denial, redaction and isolation of saved-paper metadata, revocation, and two notification worker passes with a mocked correction.
- Full accessibility conformance, large-library benchmarks, the paid semantic endpoint, browser-based role management, current figure-image previews, and sustained worker operation in staging are pending.
