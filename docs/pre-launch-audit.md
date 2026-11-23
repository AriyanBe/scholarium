# Scholarium pre-launch audit

**17 November update:** the eight hosted migrations are now applied and onboarding RPCs work. A fresh verified backup and populated rehearsal preceded execution; original data was preserved. The app is now moving to one native Next.js deployment. See [current migration evidence](release-2026-11-17.md), [endpoint parity](unified-architecture.md), and [hosting limits](unified-deployment.md). The audit below is the 16 November historical baseline; its missing-migration/proxy findings are resolved, while SMTP, live Zotero, accessibility, load and operational gates remain open.

Audit date 16 November 2026. Verdict **NO-GO for public launch**. The verified local build is a release candidate for staging once the deployment target is approved and provisioned.

## Release blockers

1. **Hosted onboarding is blocked.** The app and API are configured to use Researcher Development. On localhost, Fastify `/health` returned 200 and both direct and proxied onboarding returned the expected 401 without a bearer. The hosted Auth service returned 200, but PostgREST returned `PGRST202` for `profile_onboarding_status`. The hosted ledger confirms that the migration creating this function is absent. The same anonymous RPC call against the migrated loopback stack returned a permission denial, and authenticated local accounts passed the onboarding flow.
2. **Production traffic limits are unproven.** Fastify currently limits by peer IP with `trustProxy: false`. When traffic passes through the Next.js bridge, multiple users can share that bucket. Provider quotas and metadata throttling are per process. Validate a trusted proxy boundary and a shared or authenticated-user limiter under concurrent staging traffic before launch.
3. **Operational acceptance is open.** Hosting, public domains, real SMTP delivery, service monitoring, and a timed backup/restore and rollback drill still need staging sign-off. Real Zotero credentials and a disposable collection are needed for the live write test. Require the real Zotero acceptance test before advertising that integration.
4. **Release accessibility and load gates are open.** Keyboard and responsive spot checks passed. Cross-browser assistive technology, contrast, large libraries/projects, provider degradation, scheduled worker load, and concurrency need staging verification.

The application now keeps onboarding enforced and shows distinct messages for a missing profile schema, API configuration problems, connectivity failures, and an expired session. The existing hosted project remains blocked until the schema change is approved and applied.

## PubMed and full text

The final controlled live run passed 11 of 11 checks. PubMed returned results for keyword search, a Boolean/fielded scientific query, an exact-title search, an author query, a PMID, and a DOI. Two date-filtered pages using the provider cursor returned six distinct PMIDs from 2020 onward. An improbable title returned an empty result. PubMed, OpenAlex, and Crossref each returned the reference DOI, and deduplication retained the PMID, PMCID, and all three sources. Europe PMC returned structured text. The automatic downloader retrieved the PLOS version of record and the production browser rendered it. [PubMed reference record](https://pubmed.ncbi.nlm.nih.gov/17375194/) and [Europe PMC full text](https://europepmc.org/articles/PMC1817752).

The adapter now uses direct identifier queries, preserves ESearch order, treats malformed provider replies as failures, and uses a title-proximity fallback with an exact normalized title check. PubMed publication type, DOI, PMCID, journal, authors, date and abstract were checked. A PMC link identifies a repository record and carries no inferred re-use license. Retraction metadata and provider rate limits are covered by deterministic fixtures. The search UI pages a bounded federated result set. The adapter cursor test is separate from that UI pagination. [NCBI E-utilities parameters](https://www.ncbi.nlm.nih.gov/books/NBK25499/) and [Crossref singleton lookup](https://api.crossref.org/swagger-ui/index.html).

The access audit found both PLOS and PubMed Central PDF candidates for the reference paper. For `10.1093/nutrit/nuag103`, the resolver returned no retrievable PDF. Publisher access terms remain unverified.

## Recommendations

Seven local profiles were exercised by changing the explicit interest on a disposable account. Neuroscience, genomics (the genetics/genomics representative), molecular biology, bioinformatics, oncology, chemistry, and computer science each produced 20 topical first-page results with a matching reason, stable repeated results, distinct identifiers and a nonoverlapping second page. No sampled feed reported provider warnings.

The feed searches the first three interests, ranks matches against the configured interests, and uses recentness as a secondary signal. Followed OpenAlex author and journal results use evidence from their provider filters. Existing journal names can also match the publication journal. Saved references are suppressed when their identifiers can be matched, and confirmed retracted records are excluded. Empty or unmatched interests lead to the discovery empty state. The current feed does not use projects, reading history, or a separate discipline profile as ranking inputs. Citation count does not affect ranking. Pagination uses a bounded candidate set and provider metadata cache. A cache refresh or user preference change may change subsequent pages.

## Feature verification matrix

**Verified** means the primary flow passed in this run. **Limited** means useful coverage exists with an identified gap. **Manual verification** means the production dependency or primary browser flow still needs an acceptance test. Earlier milestone reports are not counted as fresh verification.

| Feature | Status | Evidence and gap |
| --- | --- | --- |
| Public landing and legal pages | Limited | Static production build passed. Public HTTPS, legal copy, metadata and link acceptance are pending. |
| Auth, confirmation, recovery and sign-out | Limited | Local Mailpit received signup, recovery, magic-link, and both email-change messages. Links, permitted redirects, password update, sign-in, refresh, invalid token handling, sign-out, and deletion passed. Hosted inbox delivery, branding, mobile email rendering, and any enabled security notices remain manual. |
| Profile setup and private routes | Broken on hosted target, verified locally | Missing hosted migration. New local account was gated, completed profile opened private routes, and re-sign-in retained the completed profile. Browser verified an existing completed profile enters the workspace. |
| Scholarly search and identifiers | Verified | Live PubMed cases and three-provider DOI merge passed. Browser found and opened the DOI. Exact provider matching uses the documented identifiers. |
| Recommendations and discovery | Verified for sampled profiles | Seven topics and second pages passed, with outages covered in deterministic tests. Provider quotas under concurrent users and broad relevance sampling remain open. |
| Author and journal following | Limited | Local writes and RLS passed. Provider-filtered author and journal evidence needs a live two-account staging workflow. |
| Scholarly news, advanced search, trending and author timelines | Limited | Automated provider matching, keyword fallback, trending calculation, identity and feed parsing. Live paid semantic mode and complete browser coverage remain manual. |
| Abstracts, open full text, and automatic PDF | Verified for the reference paper | Live metadata and Europe PMC structured text. Browser rendered PLOS PDF with source attribution. File guards, wrongful content, oversized bodies, redirects and unsafe IPs tested with fixtures. |
| PDF navigation, text search, tabs, and progress | Limited | Browser search, page navigation, reload restoration, theme switching, and manual import of the repository's synthetic PDF passed. Tab/cancellation tests and local annotations/progress passed. Text selection and saved-highlight restoration need fresh staging browser QA. |
| Citation previews, figures/tables, supplements and split notes | Limited | Structured parsing and positive/negative provider fixtures. Browser exercised panel visibility, while full citation/figure navigation and note editing still need staging QA. |
| Library, collections and smart collections | Limited | Local save, collection membership and cross-user isolation passed. Filter behavior passes fixtures. Complete browser lifecycle, removal and large library tests remain. |
| Citation manager, CSL and BibTeX/RIS | Limited | Import, deduplication, styles and format behavior covered by automated tests. Browser download/import and external compatibility need acceptance. |
| Zotero | Manual verification | Mocked DOI duplicate lookup, concurrent save suppression and stale collection handling. Local RLS denies ciphertext access. Live OAuth is outside this product flow. A scoped personal-library key is needed to test the implemented key-based connection, collections and write. |
| Research projects and collaboration | Limited | Three local accounts passed task update, archive, viewer/editor permissions, private and shared note isolation, revocation, denied escalation, constrained ownership transfer, and deletion. Project media, comment interactions and complete browser role flows remain. |
| Connections, paper sharing, messaging and blocking | Verified locally | Three-account local integration and PostgreSQL checks covered private sharing and block enforcement. Hosted browser acceptance remains open. |
| Workspace home, global search and command palette | Limited | Authenticated local data isolation and browser workspace startup passed. Automated grouping/layout/navigation checks. Repeat keyboard and accessibility coverage in staging. |
| Notifications and publication alerts | Limited | Mocked schedules, deduplication, retraction provenance and partial provider outage tested. Worker deployment and long-running delivery unverified. |
| Resource links, knowledge graph and paper comparison | Limited | Fixtures cover exact relationships, graph semantics and source-backed evidence. Live project snapshot and resource browser acceptance remain manual. |
| Library backup and account export | Limited | Local account export, backup preview, two restores without duplication, and private cross-account defaults passed. Automated fixtures cover RLS, schema validation and secret stripping. Large archives and recovery drills remain. |
| Institutional access | Manual verification | Administrator-approved link routes exist. Entitlements, federated sign-in and institution-by-institution review are outside verified scope. |
| Research calendar, notebook, manuscript workspace, submission checklist, dedicated evidence matrix, activity timeline, complete workspace backup and offline draft synchronization | Not implemented | Existing paper comparison and library backup cover narrower workflows. Exclude the missing workflows from launch claims. |
| SwiftUI client | Manual verification | Source is preserved. A signed macOS/device run is outside this Windows web release audit. |

## Security

- Replayed all 14 migrations on isolated PostgreSQL with 789 migration assertions, 11 RLS assertions and zero PL/pgSQL lint findings. Reviewed restrictive onboarding policies, owner scoping, authenticated-only RPC grants, pinned definer search paths, collaboration membership, protected integration data, and account-deletion cascade. The hosted ledger was read without applying migrations.
- Auth validates Supabase bearer identity before access. Database authorization remains tied to the caller. The proxy forwards the bearer to a fixed configured origin, blocks redirects, and omits secrets and upstream error details. Request logs omit query strings and the onboarding warning logs only a reason code.
- PDF requests resolve from DOI-only candidates with bounded sizes and verified public addresses, redirects, and file signatures. Untrusted scholarly text and note Markdown are rendered without importing raw HTML. Re-audit the deployed CSP and network egress policy in staging.
- Zotero API requests forbid redirects and duplicate DOI saves serialize within one API process. Zotero write tokens and version checks guard retries and edits. An edit conflict returns a retryable 409. Separate processes or external writers can still race an identical creation. [Zotero Web API write rules](https://www.zotero.org/support/dev/web_api/v3/write_requests).
- Updated the compatible TypeScript ESLint tooling to address the transitive minimatch advisory. Both the production-only and complete npm audits reported zero known vulnerabilities on the updated lockfile.

## Measurements

Single-user loopback/provider samples, with no size or concurrency benchmark. PubMed keyword, author, DOI, exact-title and Boolean cases took about 0.9–1.6 s each. The two-page date test took 2.36 s. Exact DOI federation took 1.20 s. The PLOS PDF backend check took 1.07 s. The Europe PMC structured article took 13.65 s in this run and merits staging monitoring. Seven cold feed requests took approximately 0.89–2.09 s. Most cache-hit requests together with their second-page query took approximately 0.06–0.14 s, with one topic at 1.32 s. Browser checked mobile navigation focus restoration and CSS theme switching with the PDF canvas intact. These measurements do not establish an SLO or WCAG 2.2 AA conformance.

## Validation commands

| Check | Outcome |
| --- | --- |
| `npm.cmd run typecheck` | Passed for shared TypeScript, the landing app, and the research app. |
| `npm.cmd run lint` | Passed. |
| `npm.cmd test` | 67 passed, 0 failed, 0 skipped. |
| `npm.cmd run build` | Passed for Fastify and both Next.js apps. |
| `npm.cmd audit --omit=dev` and `npm.cmd audit` | Both passed with zero known vulnerabilities after the compatible lint-tool update. |
| `node scripts/audit-migrations.mjs` | Fourteen migrations, 789 migration assertions, 11 RLS assertions, and zero PL/pgSQL lint findings. |
| `supabase test db supabase/tests/rls.test.sql` | All 11 RLS and grant checks also passed on the running local Supabase stack. |
| `node --import tsx scripts/web-integration.ts` | Passed with three disposable loopback accounts and live literature search. |
| `docker build -f services/api/Dockerfile -t researcher-api:release-audit .` | Local image built and its Fastify health route returned 200. |
| Hosted migration dry run with `--skip-vault` | Reported the eight pending migrations and applied none. |
| `npm.cmd run security:secrets -- --history --artifacts` | Zero credential matches in the working tree, history, and scanned build artifacts. |
| Browser smoke | Tested locally using the production Next.js build, loopback Auth/API, and the PLOS reference paper. |

## Pending hosted migrations

The linked Development project has the original six migrations. Its pending set in order is:

1. `202611160003_reading_workspace.sql`
2. `202611160004_library_restore.sql`
3. `202611160005_paper_notifications.sql`
4. `20261116155724_research_projects.sql`
5. `20261116161220_publication_alerts.sql`
6. `20261116161558_project_collaboration.sql`
7. `20261116173739_profile_onboarding.sql`
8. `20261116182453_research_intelligence.sql`

No migrations were added. Confirm the named staging project and review the authenticated RPC/role changes before applying these in order. Verify the existing-profile backfill as well as the new-account guard. For local QA, point both the frontend and API at the same loopback Supabase project. Keep ignored hosted configuration intact unless changing the intended local target.

## Staging and deployment checklist

1. Approve a target and verify the migration ledger. Back up database and authentication data using the selected provider's supported tools. Rehearse restore in a separate project. With this CLI version, review the list with `npx supabase db push --remote=<approved-staging-ref> --dry-run --skip-vault`. Obtain approval before a remote apply. Recheck the ledger, PostgREST schema and both onboarding branches after an approved apply.
2. Build and deploy the three services together. Build `apps/web` to static `out`, run `apps/research` as a Next.js Node service, and run the Fastify image from `services/api/Dockerfile`. Point `RESEARCH_API_URL` to the private or trusted API ingress. Set exact HTTPS origins, DNS, certificates, HSTS and a tested Next.js-compatible CSP. Verify favicon, touch icon, legal/support URLs and static routes.
3. Keep `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `INTEGRATION_ENCRYPTION_KEY`, `WEB_ORIGIN`, `HOST`, and `PORT` in the appropriate API environment. Only the server holds the Supabase secret key and canonical 32-byte base64 encryption key. Set frontend `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_SITE_URL` at build time. Set `NEXT_PUBLIC_APP_URL` for the landing site. Public variables contain public keys or URLs.
4. Configure Supabase Site URL and exact `/auth/callback` and recovery redirect allowlists. Set scoped custom SMTP credentials and a verified sender with SPF, DKIM and DMARC. Test received signup, recovery, email-change and any enabled magic-link/security emails on desktop and mobile with staging inboxes. Review branding and single-use link behavior.
5. Set optional `CONTACT_EMAIL`, `NCBI_API_KEY`, `OPENALEX_API_KEY`, and `UNPAYWALL_EMAIL` on the server. Leave `OPENALEX_SEMANTIC_SEARCH` disabled until its credit budget is approved and tested. Schedule `npm run notifications:scan` as a run-once job with a nonoverlap policy, or run a single `npm run notifications:scan -- --watch` worker with a validated `NOTIFICATION_SCAN_MINUTES`. Set `INGEST_QUERY` only if deploying ingestion. Monitor rate limits, repeated 5xx, PDF timeouts, and worker failures without logging queries or private content.
6. Use `/health` for process liveness. Add synthetic Auth/database/readiness checks and provider timing alerts. Exercise two independent staging browser accounts, Zotero, provider partial outages, shared IPs, CSP, assistive technology and large data sets. Keep moderation and support ownership explicit.
7. Record immutable image/build identifiers, the migration ledger, and the previous known-safe release. Roll back application and API together where possible. Retain database migrations during app rollback unless a separately tested rollback and recovery plan is approved. Keep backups and encryption material protected and rehearse recovery before public launch.
