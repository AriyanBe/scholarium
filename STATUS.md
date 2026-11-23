# Researcher project status

## Scholarium Vercel release candidate — 22 November 2026

The selected host is Vercel and the owner acquired `scholarium.app`. The release configuration uses the `apps/research` project root, Node 24 and the root lockfile. Automatic Git deployment is disabled. Large browser backup imports use the existing user-authorized Supabase transaction and large JSON exports stream in chunks. No database migration is required.

Local verification passed typecheck, lint, both production builds, and 72/72 tests on each transport. npm reported zero known production dependency vulnerabilities. All 228 files in the unified API build trace resolved. A loopback production smoke test returned 200 for the landing page, health endpoint, Auth callback and PDF worker, and 401 for anonymous workspace API access. Protected Vercel preview acceptance and public cutover are pending. See the [release guide](docs/vercel-deployment.md).

## Unified application verification — 22 November 2026

The public site, authenticated workspace and API run in one Next.js process. Start locally with `npm run dev` and open `http://localhost:3002`. The Fastify adapter remains available for regression tests.

Typecheck, lint and production build passed. The reference and Web transport suites each passed 70/70 tests. The production dependency audit reported zero known vulnerabilities. Browser QA opened DOI `10.1371/journal.pone.0000308` in the integrated reader, rendered its five-page PDF and returned 155 matches for `data`. Mobile navigation was visible at 390 × 844. These checks cover one browser and one live PDF. The [compatibility report](docs/unified-architecture.md) and [private staging checklist](docs/unified-deployment.md) record the remaining acceptance work.

## Current release and architecture status — 17 November 2026

**Hosted migrations complete; public launch remains NO-GO.** All eight reviewed migrations were applied after a fresh encrypted backup and populated isolated rehearsal. The remote ledger contains all 14 versions. Original accounts and research records were preserved. The three original accounts need to complete onboarding using their own profile information. See [migration and recovery evidence](docs/release-2026-11-17.md).

The application is being consolidated into one Next.js deployment. The public landing is at `/`, the private home at `/workspace`, and native API Route Handlers at `/api/v1/*` reuse the extracted business logic. The HTTP proxy is removed. Fastify is retained solely as a compatibility/reference transport until critical parity and external integration acceptance are complete. Existing library, reader, discovery and collaboration modules remain intact. No hosted schema/configuration changes were made under this architecture refactor.

See [endpoint compatibility inventory](docs/unified-architecture.md) and [provider-neutral deployment, cost and operations guide](docs/unified-deployment.md). No host or domain has been selected; no DNS, public deployment, public signup setting or payment collection was enabled. Donation support defaults off. No mandatory paid AI dependency was introduced.

Hosted QA verified confirmation/recovery tokens, sign-in/refresh/logout, onboarding, search, feed, library/collections, annotations/progress, accepted-only messages/shares and third-user isolation. A separate QA project check verified invitations, viewer/editor permissions, denied escalation and write-permission revocation. Three labeled QA accounts and their records were retained. These checks do not prove real email delivery or live Zotero writes.

The release blockers are exact-host runtime/resource acceptance, SMTP inbox delivery, scoped Zotero write acceptance, scheduled-job deployment, cross-browser accessibility/load QA, operator/legal information, off-device recovery media and restored Auth/Storage service testing. Existing manuscript, notebook, calendar, dedicated evidence-matrix and offline-sync requests remain unimplemented; unification does not manufacture them.

## Historical milestones

The dated sections below record earlier states. Their statements about pending migrations or a separate API are superseded by the current status above.

## Researcher 3.0 workspace

The signed-in home now shows resumable reading, opt-in recent history, active projects, upcoming milestones, reader notes, publication alerts, follows, and recommendations. Discover remains available from the sidebar. Quick search and the grouped workspace search share an authenticated API. Smart collections reuse existing library, reading, note, and project records. Dashboard layout and saved filter presets are browser-local and account-scoped.

Typecheck, lint, all 62 automated tests, both production builds, and the fresh PostgreSQL migration and RLS audit passed. npm reported zero production dependency vulnerabilities. The repository, Git history, and build-artifact secret scan found no matching credentials.

Local browser QA covered dashboard customization through reload, keyboard command selection, a private project deep link, Escape and focus restoration, narrow-screen search, and project-filter presets restored after reload. A two-account smoke test exercised local Auth and PostgREST, including project milestones, datasets, notes, bibliographies, private response headers, and history opt-out. It also verified that an authorized viewer could find an explicitly shared project note and that revocation removed it from search. This slice adds no migrations, environment variables, or dependencies.

See [workspace behavior, staging and manual QA](docs/workspace-3.md). Annotation versioning and cross-paper notes are next. Notebook and manuscript workflows, dedicated evidence matrices, project productivity and calendars, expanded backups, offline editing, and release hardening remain pending.

## Scientific intelligence phase 1

Added OpenAlex knowledge graph navigation and sourced comparison of two to ten papers. The graph separates directed citations, recommendations, authorship, topics, and saved membership. Comparisons accept short source excerpts and sourced researcher corrections and export to Markdown and CSV. The new additive migration extends private project entries with versioned snapshots and was applied to the local stack. See [staging instructions and QA](docs/research-intelligence.md).

Verified live citation traversal, keyboard interaction, reader-tab navigation, two-paper comparison, CSV download, and snapshot restoration in the local production browser. An Auth and PostgREST smoke test confirmed owner access, outsider isolation, and onboarding enforcement. The evidence-grounded assistant and subsequent phases are pending.

## Profile onboarding and workspace appearance

Added mandatory profile completion using persisted Supabase profile and preference data, with an acknowledgement for accounts that still need onboarding. Fastify and Supabase enforce the completion prerequisite for protected capabilities. Existing complete profiles are recognized by the additive migration, which has been applied only to the local stack.

The workspace displays the saved profile name, stores the desktop rail preference per browser, and uses a modal drawer on mobile. Both web apps use the supplied Researcher artwork and serve matching browser and Apple touch icons. Settings sections share the theme canvas. See [setup and manual QA](docs/profile-onboarding.md).

Local validation passed 49 automated tests, 789 migration assertions, 11 RLS assertions, both production builds, and the production dependency audit. A local signup-confirmation token test and browser QA covered the onboarding gate, Settings personalization, themes, and keyboard navigation.

## Advanced research workspace

Added structured citation previews and document navigation, sidebar notes, private projects and project bibliographies, reference intake and CSL formatting, registered research resource links, opt-in hybrid search, citation-based trends, author timelines, and saved-paper publication alerts. Project owners can invite accepted connections and explicitly share bibliographic records, notes, and selected highlights. Viewer and editor permissions, scoped comments, revocation, and restricted ownership transfer are enforced in PostgreSQL.

The three additive migrations were applied to local Supabase. The hosted project still uses its existing schema. See [advanced workspace setup](docs/advanced-research.md) for deployment order, provider settings, staging QA, and the scope of remaining work.

Validation passed 44 automated tests, both production web builds, 775 migration assertions and 11 RLS assertions with no PL/pgSQL findings. The production browser exercised project and reader workflows, references, keyword fallback, trending, and an author timeline. Local Auth and PostgREST verified isolation, viewer write denial, revocation, and alert deduplication with mocked providers. Paid semantic search and release-level accessibility and load tests are pending.

## Persistent reading workspace

Added persistent paper tabs, recent and resumable reading, four appearance preferences, PDF text search, library citation exports and JSON restore, and opt-in in-app paper alerts. The three additive migrations reuse the existing progress, notification and subscription tables. See [workspace setup and QA](docs/reading-workspace.md) for migration order, worker configuration and limits.

Local production-browser QA verified PDF search matches and markers, page and zoom restoration, tab close/reopen and browser navigation, Sepia persistence, recent reading, duplicate-safe JSON restore, and opening a synthetic alert into a tab. Fresh PostgreSQL replay passed 659 pgTAP checks with no PL/pgSQL findings. The notification worker uses mocked providers in automated tests.

## Hosted Supabase configuration

Researcher Development (`bqldjuamliwqbuzdgtil`) is configured locally through ignored environment files using the hosted project URL and the new publishable/secret key formats. Privileged keys are backend-only; public-environment validation rejects secret, service-role, encryption and password variables before either Next.js application builds. The Zotero integration uses a generated canonical 32-byte encryption key stored only in the ignored root environment. No existing encrypted integrations required re-keying.

Git-ignore rules cover root and nested `.env`/`.env.local` files. `.env.example` files contain placeholders only. `node scripts/check-secrets.mjs --history` found zero credential locations in the working tree, index, reachable Git objects or reflog. No credential exposure requiring rotation was found.

The opt-in hosted verification passed real Supabase Auth confirmation-token, password sign-in, refresh/session persistence, logout, password-recovery-token and password-update flows; Fastify bearer validation; live discovery/search and Europe PMC full text; hosted saves, collections, annotations, progress, follows, profiles, accepted connections, private paper sharing/messages, account export and third-user isolation. It created three clearly labeled QA accounts/records and retained them because hosted data deletion was prohibited. Real inbox delivery to the designated QA inbox still requires a user-completed signup/password step and confirmation-link click. Zotero network writes remain pending because no scoped Zotero credential was supplied.

## Hosted migration approval audit

The six migrations for Researcher Development (`bqldjuamliwqbuzdgtil`) were audited and corrected in the repository. All six pass fresh isolated PostgreSQL replay, 637 pgTAP assertions, and PL/pgSQL lint with zero findings; the current application suite has 23 passing tests. Fixes cover inherited TRUNCATE/table grants, minimal service-role access, immediate RPC restrictions, rate-limit evasion, FK indexes and snapshot validation. See `docs/supabase-migration-audit.md` for the per-file report, compatibility conditions and deletion semantics. The user subsequently confirmed all six were applied successfully to the hosted development project; this workspace did not reapply, reset or repair them.

## Web-first implementation - verified local milestone

The new web-first direction supersedes the historical iOS-first ledger below. SwiftUI and all original migrations are preserved. Reuse assessment and architecture are in `docs/architecture/web-first.md`.

### W1 — authentication, discovery and search

Added `apps/research` with separate app-subdomain deployment, Supabase sign-in/registration/recovery, authenticated navigation, fixed-upstream API bridge, live feed and search UI, shared contracts and editorial design tokens. The client-only app uses implicit email links so confirmation and recovery can open in a different browser; password updates are disabled unless the link established an authenticated recovery session. No demonstration login or runtime fixtures. Real hosted email confirmation, password sign-in, session persistence and logout are verified. A cross-browser recovery regression was found during the real inbox test and corrected; the replacement mail-link round trip remains to be rerun.

### W2 - integrated reader and personal library

Implemented Europe PMC open-access text, original legal-access links, in-memory PDF.js reading with selectable text and fingerprint-scoped highlights, private annotations and reading progress, library notes/tags/status, collections and citation export. Saved-item updates use the existing revision RPC with explicit conflict handling. Live Europe PMC check returned 19 sections for DOI `10.1186/1471-2164-9-562`. PDF bytes are not uploaded or stored offline.

The PDF reader now retrieves accessible copies on demand through the authenticated DOI endpoint and shows the delivering source, reported license and version when known. It retains the current document in memory across reader tabs and keeps manual import available. The downloader validates public IPv4 addresses and redirects, limits time and size, and checks PDF headers and trailers before delivery. PMC downloads use the licensed cloud dataset.

The production browser test opened the five-page PLOS example and checked selectable text, page navigation, zoom and returning to the PDF tab. A separate live check retrieved the same paper from PMC Cloud with its reported CC BY license. The Nutrition Reviews example offered retry and manual import, and the local PDF fixture rendered through that fallback. The production dependency audit reported zero vulnerabilities.

### W3 - following, integrations and private collaboration

Implemented OpenAlex journal/author directory and followed-source feed retrieval; NIH/NSF official news with partial failure warnings; existing encrypted Zotero connection and item-save workflows; administrator-approved institutional browser routes; profiles, privacy controls, private connection requests, accepted-only messages and paper snapshots, blocking/reporting, account export and deletion. Additive migration `202611160001_web_application.sql` preserves all earlier migrations. SQL tests cover cross-user follow/annotation/progress isolation and private paper sharing. Live NSF returned 15 items; NIH returned HTTP 403 and is reported unavailable without bypass.

### W4 - validation and release preparation

API and both Next.js production builds pass. TypeScript, ESLint, formatting and 21 automated tests pass. Local Supabase is running with all six migrations; all 11 pgTAP checks pass. Actual Supabase default function privileges exposed anonymous RPC grants missed by the earlier stub harness; additive migration `202611160002_explicit_function_grants.sql` revokes them explicitly.

`scripts/web-integration.ts` passes real Auth sign-in, live search, library/collections, annotations/progress, follows, accepted sharing, third-user isolation, blocking, export and recent-login deletion with cascading private-record cleanup. Disposable test accounts are removed automatically.

Browser checks pass for password sign-in, discovery, DOI search, open-access full text, save/reopen paper, note persistence, reading progress, collection creation/membership, and PDF import/rendering/word selection/highlight persistence. Desktop dark theme and a 390px mobile library layout were visually inspected. A clearly labeled test PDF is confined to `tests/fixtures`. Full-text reopen preserves progress, and Mark as read updates a saved paper's library status. Numeric XML entities now decode correctly, with regression coverage.

Both sites share design tokens; the landing identifies the web-first direction. Added app manifest without offline data caching, PDF worker preparation for development/build, and `docs/web-deployment.md`. Local-only credentials live in ignored files. A retained local browser-test account supports reviewing the app; it is not a product demonstration login.

The shared web palette now uses a white foundation with an accessible PubMed-inspired blue accent across the landing page, authenticated workspace, navigation, calls to action and authentication screens. Automatic dark/green theme overrides were removed. Registration and password recovery require a second matching password field and display an inline mismatch error before any credential update is attempted.

Internal-page refinement now treats the existing landing page as the immutable visual reference. The authenticated shell, discovery/dashboard, search, library and collections, reader, profile/settings, connections and institutional views use its serif/sans typography, midnight-blue/blue palette, restrained borders and editorial spacing. Authentication is a compact centered card. The legacy `/account` route now separates sign-in, recovery, password update and account management into distinct views while preserving Supabase sessions, export and deletion behavior. Both Next.js production builds pass; automated browser rendering was unavailable for the final cross-page visual pass.

Remaining release gates: user-observed delivery and link completion for confirmation/recovery email, complete accessibility/keyboard and cross-browser testing, Zotero writes using a scoped real account, registered institutional authentication routes, deployment/SMTP/domain configuration, performance/backup/monitoring checks and legal review. ORCID remains self-reported. Messaging refresh is manual. PDF files are memory-only; offline PWA synchronization is not implemented. No production deployment or unsupported institutional entitlement is claimed.

The historical milestones below describe the preserved native implementation; their native-only limitations do not describe the new web client.

Updated: 2026-11-15, America/Chicago. Workspace: `C:\Documents\Researcher`.

**Historical native implementation record follows.** Current web verification is recorded above. The preserved native app has not been compiled or tested on a device in this Windows environment.

## Milestone ledger

| Milestone       | Implemented files and behavior                                                                                                                                                                                                                                     | Verification                                                                                                                  | Remaining / next work                                                                                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Foundation   | Monorepo, architecture and API contracts; 33 public database tables plus Supabase Auth users, RLS and migrations; email/Apple auth source, Keychain refresh; native system typography/accent colors; Next.js website; GitHub Actions and environment configuration | TypeScript, lint, Next.js production build; migrations executed in embedded PostgreSQL                                        | Real Supabase project, SMTP, Apple configuration, Xcode/device compilation. Native visual design still needs refinement.                                                                                                                         |
| 2. Discovery    | PubMed, OpenAlex, Crossref adapters; normalized model, DOI/PMID deduplication, date precision, retraction/preprint indicators, deterministic ranking, bounded caching/throttling/retries; native search/feed; Crossref journal lookup and preference following     | Live Tetrahymena comparative genomics searches returned real results from each of three providers; parser/ranking/dedup tests | Unified Boolean grammar, all advanced filters, followed authors, news, additional adapters, indexed search and full incremental ingestion. Followed journal preferences rank results but do not yet reliably retrieve every journal publication. |
| 3. Reading      | Abstract view, source links, Unpaywall resolver interface, authorized PDF import, PDFKit search/highlight/underline/note/bookmark, local reading progress                                                                                                          | Source inspection; resolver validation tests                                                                                  | Device verification, structured full-text/JATS, licensed PDF direct downloads, cross-device annotations/progress. PDF annotations currently persist only in the local PDF.                                                                       |
| 4. Library      | SwiftData metadata, notes/tags/status; queued saves, revision-aware RPC and explicit conflict UI; private collections; encrypted Zotero key connection, collections and confirmed reference creation, duplicate DOI check; RIS/BibTeX                              | PostgreSQL stale-write and ownership tests; encryption/citation tests                                                         | Zotero credentialed integration tests; collection pagination/import and full bidirectional sync; batch organization; all-record native pagination; background tasks; deletion tombstones.                                                        |
| 5. Institutions | Administrator-only directory, approved HTTPS routes, permanent personal identity, unverified affiliation schema                                                                                                                                                    | RLS and client write boundaries inspected                                                                                     | No institution is preconfigured. OpenAthens/Shibboleth/SAML/OIDC federation and entitlement handshakes are not implemented. This is infrastructure, not completed institutional sign-in.                                                         |
| 6. Connections  | Private/discoverable profile settings, requests, atomic acceptance, accepted-only messaging, DOI sharing, blocks/reports; no public engagement metrics                                                                                                             | Multi-user PostgreSQL authorization tests including third-party denial and blocking                                           | Device flows; institution/ORCID search, verified ORCID OAuth, email invites, QR profiles, photos, selected publications, live message updates, operational moderation.                                                                           |
| 7. Refinement   | Security headers, input limits, token-safe logging, metadata cache, accessibility labels/native controls, responsive website, light/dark website, privacy consent default off                                                                                      | Lint/typechecks/tests; desktop browser rendered website                                                                       | APNs, quiet-hour delivery, digest, saved-search notifications, performance testing, VoiceOver/iPad audit, universal links, complete native design QA. No analytics collector is installed.                                                       |
| 8. Release      | API Dockerfile, CI, Dependabot/secret scan workflows, legal drafts, account recovery/export/deletion website, deployment runbook, acceptance checklist, App Store copy draft                                                                                       | Static build and initial automated checks                                                                                     | Legal/operator details, icon/privacy manifest, signing, screenshots from actual app, Apple token revocation, cross-device deletion cleanup, monitoring/backup validation, TestFlight and production deployment.                                  |

## Verified in this workspace

- `npm run typecheck`: TypeScript backend and website pass.
- `npm run lint`: passes.
- `npm test`: 15 tests pass, including a multi-step PostgreSQL integration test with three distinct users, real RLS, cross-owner foreign-key rejection, connection acceptance, message/block isolation, revisions and deletion cascades.
- `npm run build`: API compilation and Next.js static production export pass. Webpack is selected because Turbopack's child-process startup failed in the Windows sandbox.
- Live provider smoke: three real results each from PubMed, OpenAlex and Crossref. No fixture results are returned by runtime search.
- Desktop website: browser-rendered and visually inspected in the system's dark theme. Mobile, keyboard and screen-reader audits are not complete.
- Xcode project generated on Windows. Swift compilation, Swift tests and simulator/device testing **not run**.
- Supabase pgTAP checks authored, but the Supabase CLI/Docker suite **not run** because Docker daemon is stopped. Embedded PostgreSQL supplies an Auth contract stub, not real Supabase Auth/PostgREST.
- No credentials, provider account state, institutional access, Zotero writes or production deployment were fabricated.

## Required flows

| Flow                                                      | Current evidence                                                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| A: Apple → onboarding → journal → paper → collection      | Code paths present; requires signed iOS build and Supabase Apple setup; not end-to-end verified.                    |
| B: Institution → entitled paper                           | Approved browser route infrastructure only. Federation and entitlement implementation remain.                       |
| C: Zotero → collection → saved record                     | Real API connector and native save action present; requires scoped user key and encryption configuration to verify. |
| D: Connect → accept → share                               | SQL authorization path tested with separate users; device UI not verified.                                          |
| E: Offline PDF → annotate → synchronize                   | Local PDF persistence implemented; annotation synchronization missing, so the complete flow does not yet work.      |
| F: Tetrahymena search → filter → abstract → save → export | Live search verified; native save/filter/export paths require device integration testing.                           |

## Immediate continuation order

1. Run macOS CI/Xcode and fix compiler/device failures before extending Swift UI. Configure a staging Supabase project and run the acceptance flows with two accounts.
2. Complete offline annotation/progress synchronization, library pagination/cross-device deletion cleanup and conflict tests. Ensure account deletion removes local state and revokes Apple grants.
3. Finish journal/author feed retrieval, source schema/response-size validation, raw provenance, retraction correction semantics, and bounded incremental ingestion windows.
4. Implement approved institutional federation and ORCID OAuth with real registered application details. Keep Mendeley disabled until its supported API/scopes are verified.
5. Add the remaining source/news adapters, notification pipeline, universal links and native UI automation. Complete accessibility, performance, legal and operational release gates.

## Environment notes

Node 24, npm 11, Python, Git and Docker CLI are available. Swift/Xcode are absent. Docker engine is not running. Restricted-shell npm downloads failed DNS; approved dependency installation succeeded outside the sandbox. No system configuration or credentials were changed. Local Git commits require escalation because `.git` is protected by workspace permissions.

See [README.md](README.md), [API contract](docs/api/contract.md), [threat model](docs/security/threat-model.md), and [release acceptance](docs/deployment/acceptance.md).
