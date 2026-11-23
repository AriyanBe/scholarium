# <img src="apps/research/app/icon.png" alt="" width="36" height="36"> Scholarium

**Discovery belongs to everyone.**

The deployment target is **scholarium.app on Vercel**. The [Vercel release guide](docs/vercel-deployment.md) covers the project root, environment variables, Auth callbacks, staging checks and domain cutover.

An independent, free scientific workspace. The primary deployment is now one Node.js Next.js application serving the public website, authenticated workspace and API, with Supabase for durable data and authentication. The preserved Fastify transport and `apps/web` are compatibility references; neither needs a separate deployment. The SwiftUI project is preserved. This remains a release candidate, not a claim of production readiness. See [unified architecture](docs/unified-architecture.md), [hosting and operations](docs/unified-deployment.md), and [migration evidence](docs/release-2026-11-17.md).

The signed-in [workspace dashboard](docs/workspace-3.md) brings together reading, projects, notes, and publication alerts. Open Quick search with Ctrl+K or Cmd+K, or build a saved filter in Library with Smart collection.

See the [pre-launch audit](docs/pre-launch-audit.md) for the current launch decision, onboarding troubleshooting, and staging checklist.

## Run locally

Requirements: Node 22.12+, npm, and Git. Docker + Supabase CLI are needed for a full local backend. Xcode on macOS is required for the iOS application.

```sh
npm ci
# Configure root .env (server secrets) and apps/research/.env.local (public values).
npm run dev
```

One local application runs on `http://localhost:3002`: public home `/`, private dashboard `/workspace`, API `/api/v1/*`. `npm run build:unified` and `npm start` run the production version. Production honors `PORT`; development uses `APP_PORT` or 3002. Root `.env` is loaded into the server process, never exposed wholesale to the browser. No separately running API is needed.

Only public Supabase URL/publishable key and site URL belong in `NEXT_PUBLIC_*`. Keep `SUPABASE_SECRET_KEY` and the original Zotero encryption key server-only. New deployments do not use `RESEARCH_API_URL`. See the [deployment guide](docs/unified-deployment.md) for strict runtime compatibility and free-tier limits. `npm run dev:api:legacy` retains the reference Fastify server for testing.

The following database reset is **local-only**, for an isolated development stack. All 14 migrations are already applied to the hosted Researcher Development project; do not reapply them or reset its database.

```sh
supabase start
supabase db reset
supabase test db
```

Configure Supabase email confirmation, recovery and confirmation redirects to the app `/auth/callback`, and the native Apple provider. Install the migrations in filename order. Institution rows must be created by an administrator only after verifying an approved route.

## iOS

Open `apps/ios/Scholarium.xcodeproj` on macOS. Configure public URLs and the anon key in `apps/ios/Config.xcconfig`, set your bundle ID and Apple development team, and enable Sign in with Apple. Target: iOS 18, iPhone and iPad. No private key belongs in the app.

The complete project is committed. To regenerate after adding Swift files, run `python scripts/xcode_project.py`. Native authentication uses Supabase's documented HTTP endpoints with Apple nonce validation, session refresh, and Keychain storage. The REST client is small and isolated so it can be replaced with Supabase Swift without rewriting views.

## Validate

```sh
npm run typecheck
npm run lint
npm test
npm run security:secrets
npm run format:check
npm run build
```

Tests include an embedded PostgreSQL instance for actual migration execution, RLS, cross-owner foreign keys, block enforcement, accepted connections, deletion cascades, and stale-write protection. The harness supplies the `auth.uid()` contract and roles; it does **not** replace Supabase integration testing. macOS CI compiles the app and runs Swift core tests. That CI has not been executed from this Windows workspace.

Live metadata smoke test (network required): `node --import tsx scripts/live-smoke.ts`. It makes one bounded search per provider; no personal data or credentials are printed. Hosted verification is deliberately opt-in: `node --import tsx scripts/hosted-verification.ts --run`. It creates labeled QA records and never deletes hosted data.

## Repository

- `apps/ios`: native app, SwiftData cache, PDFKit reader, Xcode project and Swift core tests.
- `apps/web`: public landing, legal drafts and legacy account management.
- `apps/research`: unified public website, private workspace and native Next.js API Route Handlers.
- `services/api`: framework-independent route/business modules, native Web transport, and retained Fastify reference adapter.
- `services/ingestion`: bounded cursor-based ingestion command.
- `packages`: shared contracts, citation/ranking utilities, provider adapters.
- `supabase`: migrations and pgTAP policy checks.
- `tests`: unit, HTTP and PostgreSQL authorization tests.
- `docs`: architecture, API contract, threat model, deployment and release gates.

## Integrations

Live PubMed, OpenAlex and Crossref adapters are implemented and smoke-tested. Unpaywall requires its configured email. Zotero requires a user-created personal-library read/write API key and a server encryption key; no simulated OAuth or references. Institution routes require deployment configuration and agreements. Official NIH/NSF news feeds and Europe PMC structured open-access text are integrated with explicit source-failure states. ORCID OAuth, Mendeley and additional source adapters are not implemented.

Provider documentation and limitations are recorded in [docs/architecture/providers.md](docs/architecture/providers.md). Do not interpret metadata or access links as license grants, peer-review verification, or medical advice.

See [Reading workspace setup](docs/reading-workspace.md) for the three additive migrations, scheduled paper alerts, backup limits, and manual QA.

See [Advanced research workspace](docs/advanced-research.md) for projects, collaboration, structured reading, reference management, optional hybrid search, publication alerts, and staging QA.

See [Profile onboarding and workspace appearance](docs/profile-onboarding.md) for the local migration, access rules, and manual QA.

See [Research intelligence workspace](docs/research-intelligence.md) for the knowledge graph, sourced paper comparison, private project snapshots, and staging QA.
