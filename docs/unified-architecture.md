# Unified architecture audit and endpoint compatibility

17 November 2026. Target: one Node.js Next.js application and existing Supabase. No database changes required. Fastify remains a reference transport until parity and browser acceptance pass.

## Transport inventory

All endpoints use shared Zod validation and Supabase caller-scoped clients. Protected endpoints validate Auth identity and onboarding. Zotero credentials remain encrypted, server-only. DOI PDF downloads use connection-time validated IPs, HTTPS, redirect limits and bounded memory. Bodies are 256 KB except 8 MB backup imports. Responses include JSON, citation text, and PDF bytes. PDF retrieval is bounded and buffered before response (not a live upstream stream).

| Method | Existing API | Unified route | Shared module | Verification |
| --- | --- | --- | --- | --- |
| GET | `/v1/onboarding` | `/api/v1/onboarding` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| POST | `/v1/onboarding` | `/api/v1/onboarding` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| POST | `/v1/citation-preview` | `/api/v1/citation-preview` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| POST | `/v1/bibliography` | `/api/v1/bibliography` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/health` | `/api/health` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/fulltext` | `/api/v1/fulltext` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/paper-resources` | `/api/v1/paper-resources` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/publication-status` | `/api/v1/publication-status` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/news` | `/api/v1/news` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/directory` | `/api/v1/directory` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/paper` | `/api/v1/paper` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/journals` | `/api/v1/journals` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/search` | `/api/v1/search` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/feed` | `/api/v1/feed` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/access` | `/api/v1/access` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/pdf` | `/api/v1/pdf` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/citation` | `/api/v1/citation` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| POST | `/v1/zotero/connect` | `/api/v1/zotero/connect` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/zotero/collections` | `/api/v1/zotero/collections` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| POST | `/v1/zotero/collections` | `/api/v1/zotero/collections` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| POST | `/v1/zotero/items` | `/api/v1/zotero/items` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| DELETE | `/v1/zotero` | `/api/v1/zotero` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/account/export` | `/api/v1/account/export` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| DELETE | `/v1/account` | `/api/v1/account` | `app` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/advanced-search` | `/api/v1/advanced-search` | `discovery` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/trending` | `/api/v1/trending` | `discovery` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/author-timeline` | `/api/v1/author-timeline` | `discovery` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/research-graph` | `/api/v1/research-graph` | `intelligence` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/research-papers` | `/api/v1/research-papers` | `intelligence` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/comparison-evidence` | `/api/v1/comparison-evidence` | `intelligence` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/research-artifact` | `/api/v1/research-artifact` | `intelligence` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| POST | `/v1/research-artifact` | `/api/v1/research-artifact` | `intelligence` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/workspace` | `/api/v1/workspace` | `workspace` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/workspace-search` | `/api/v1/workspace-search` | `workspace` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| GET | `/v1/library-backup` | `/api/v1/library-backup` | `library-backup` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| POST | `/v1/library-backup-preview` | `/api/v1/library-backup-preview` | `library-backup` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |
| POST | `/v1/library-backup-restore` | `/api/v1/library-backup-restore` | `library-backup` | PASS anonymous status/body parity; shared handlers; credentialed coverage below |

## Other architecture boundaries

- Most private workspace CRUD already goes directly to Supabase using the user token and RLS; no duplicate API is needed.
- Recommendation, article, discovery and metadata caches are bounded and process-local. No paid AI dependency is mandatory.
- Notification/publication scans are bounded CLI jobs; preserve them for a host scheduler or explicitly configured GitHub workflow. Do not start timers in Route Handlers. No schedule has been deployed.
- Public landing currently lives in apps/web; workspace root must move to /workspace so the preserved landing can occupy /. Public CSS must remain isolated from workspace themes.
- Next Route Handlers use the Node runtime. Undici DNS pinning is a hard runtime requirement; Cloudflare compatibility cannot be inferred from general Next.js support.
- Preserve Fastify fixtures and deployment files until all critical parity checks pass. No hosted schema/configuration changes are authorized by this refactor.

## Implemented architecture

Public and private App Router groups have separate root layouts. The original landing design/branding and CSS are preserved in the public group. Authentication, onboarding and the workspace retain their existing layouts/styles in the private group. Crossing that boundary uses a document navigation, preventing private theme CSS from leaking into the landing. Public informational pages add an independent-project explanation and an optional, disabled-by-default donation link. `/account` provides a public guide to protected settings, export, deletion and password recovery.

`services/api/src/routes.ts` owns the former route registration/business logic. `transport.ts` defines small typed request/reply contracts. `web-handler.ts` implements bounded Web Request parsing, validated identity rate limits, structured redacted logs, JSON/text/PDF response handling and cancellation. `apps/research/lib/server/api.ts` is guarded with `server-only`; the catch-all Route Handler uses Node runtime. `app.ts` is a compact Fastify adapter over the same route registry. The five domain registration modules no longer import Fastify. No new runtime dependency or database schema was added.

The PDF downloader still uses Node HTTPS with certificate verification and pinned DNS resolution. No SSRF safeguard was removed. Validated PDF buffers are sent in bounded response chunks without another full-buffer copy; the concurrency slot is held until consumption/cancellation. No PDF or integration key is uploaded by unification.

## Compatibility coverage and limitations

### Release verification recorded 22 November 2026

| Check | Result |
| --- | --- |
| `npm run typecheck`, `npm run lint`, `npm run build` | Passed |
| `npm test`, `npm run test:web` | 70 of 70 tests passed on each transport |
| `npm audit --omit=dev` | Zero known production dependency vulnerabilities reported |
| `node scripts/check-secrets.mjs --history --artifacts` | Zero matching secret locations across the scan, including Git history and build artifacts |
| Integrated PDF reader in the browser | DOI `10.1371/journal.pone.0000308` rendered five pages. Searching for `data` found 155 matches. A separate provider outage exercised the fallback. |
| Mobile workspace | Navigation visible at 390 × 844. Cross-browser and assistive-technology acceptance remain open. |

The transport test enumerates all 37 method/path registrations and compares normalized anonymous responses to Fastify. The existing API, feed, onboarding, workspace and intelligence tests run through both transports using `tests/api-harness.ts`. Unit/database/provider tests are retained. These tests cover successful mocked onboarding/feed flows, invalid inputs, access denial, malformed/oversized bodies, content types, headers, binary bytes, cancellation and limiter isolation. They do not establish successful real Zotero writes or every account-deletion flow in the Next deployment.

`unified-smoke.ts` uses the existing labeled QA account for read-only HTTP checks against localhost: onboarding, dashboard, backup, recommendations, exact DOI metadata, attributed PDF bytes and anonymous denial. It does not alter application records. The original live hosted QA and project-role checks preceded refactoring and remain database evidence rather than proof of every new UI flow.

Fastify and its dependencies are deliberately retained as the regression oracle. Do not remove them or the old landing source until the remaining credentialed integration and browser matrix is signed off. They are not required as separately hosted services. Build/start never applies migrations. Provider schedules remain opt-in and undeployed.
