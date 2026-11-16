# Researcher project status

## Web-first implementation - verified local milestone

The new web-first direction supersedes the historical iOS-first ledger below. SwiftUI and all original migrations are preserved. Reuse assessment and architecture are in `docs/architecture/web-first.md`.

### W1 — authentication, discovery and search

Added `apps/research` with separate app-subdomain deployment, Supabase PKCE sign-in/registration/recovery, authenticated navigation, fixed-upstream API bridge, live feed and search UI, shared contracts and editorial design tokens. No demonstration login or runtime fixtures. Real local Supabase password sign-in and authenticated browser discovery are verified. Email confirmation and recovery still require a complete mail-link browser acceptance run.

### W2 - integrated reader and personal library

Implemented Europe PMC open-access text, original legal-access links, in-memory PDF.js reading with selectable text and fingerprint-scoped highlights, private annotations and reading progress, library notes/tags/status, collections and citation export. Saved-item updates use the existing revision RPC with explicit conflict handling. Live Europe PMC check returned 19 sections for DOI `10.1186/1471-2164-9-562`. PDF bytes are not uploaded or stored offline.

### W3 - following, integrations and private collaboration

Implemented OpenAlex journal/author directory and followed-source feed retrieval; NIH/NSF official news with partial failure warnings; existing encrypted Zotero connection and item-save workflows; administrator-approved institutional browser routes; profiles, privacy controls, private connection requests, accepted-only messages and paper snapshots, blocking/reporting, account export and deletion. Additive migration `202611160001_web_application.sql` preserves all earlier migrations. SQL tests cover cross-user follow/annotation/progress isolation and private paper sharing. Live NSF returned 15 items; NIH returned HTTP 403 and is reported unavailable without bypass.

### W4 - validation and release preparation

API and both Next.js production builds pass. TypeScript, ESLint, formatting and 21 automated tests pass. Local Supabase is running with all six migrations; all 11 pgTAP checks pass. Actual Supabase default function privileges exposed anonymous RPC grants missed by the earlier stub harness; additive migration `202611160002_explicit_function_grants.sql` revokes them explicitly.

`scripts/web-integration.ts` passes real Auth sign-in, live search, library/collections, annotations/progress, follows, accepted sharing, third-user isolation, blocking, export and recent-login deletion with cascading private-record cleanup. Disposable test accounts are removed automatically.

Browser checks pass for password sign-in, discovery, DOI search, open-access full text, save/reopen paper, note persistence, reading progress, collection creation/membership, and PDF import/rendering/word selection/highlight persistence. Desktop dark theme and a 390px mobile library layout were visually inspected. A clearly labeled test PDF is confined to `tests/fixtures`. Full-text reopen preserves progress, and Mark as read updates a saved paper's library status. Numeric XML entities now decode correctly, with regression coverage.

Both sites share design tokens; the landing identifies the web-first direction. Added app manifest without offline data caching, PDF worker preparation for development/build, and `docs/web-deployment.md`. Local-only credentials live in ignored files. A retained local browser-test account supports reviewing the app; it is not a product demonstration login.

Remaining release gates: email confirmation/recovery browser round trips, complete accessibility/keyboard and cross-browser testing, Zotero writes using a scoped real account, registered institutional authentication routes, deployment/SMTP/domain configuration, performance/backup/monitoring checks and legal review. ORCID remains self-reported. Messaging refresh is manual. PDF files are memory-only; offline PWA synchronization is not implemented. No production deployment or unsupported institutional entitlement is claimed.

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
