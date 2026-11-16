# Researcher

**Discovery belongs to everyone.**

A web-first scientific research application: a public Next.js landing site, a separate authenticated Next.js research workspace, a shared TypeScript API, and Supabase. The existing SwiftUI project is preserved as a future iOS client; Android will consume the same backend. This repository is a substantial initial implementation, **not a production-ready or App Store-ready release**. Read [STATUS.md](STATUS.md) for verified behavior and unfinished requirements.

## Run locally

Requirements: Node 22+, npm, and Git. Docker + Supabase CLI are needed for a full local backend. Xcode on macOS is required for the iOS application.

```sh
npm ci
# Copy .env.example to .env and configure your own service credentials.
npm run dev
# In a separate terminal:
npm run dev:web
# Research application, in another terminal:
npm run dev:app
```

The API listens on `http://127.0.0.1:4000`; the website uses `http://localhost:3000`, and the research app uses `http://localhost:3002`. Search works without Supabase configuration, subject to provider access and quota. Private features fail closed until Supabase is configured. The native app requires HTTPS endpoints; use a trusted development certificate/tunnel or a staging deployment, without weakening App Transport Security.

Copy `apps/research/.env.example` to `apps/research/.env.local` and configure the public Supabase variables and server-only API URL. See [web deployment](docs/web-deployment.md) for domain, callback and release configuration. For legacy website account management, public variables go in `apps/web/.env.local`. Only the Supabase public/anon key may appear there. Set API `WEB_ORIGIN` to the exact website origin. Never put the service-role key in a client.

```sh
supabase start
supabase db reset
supabase test db
```

Configure Supabase email confirmation, recovery and confirmation redirects to the app `/auth/callback`, and the native Apple provider. Install the migrations in filename order. Institution rows must be created by an administrator only after verifying an approved route.

## iOS

Open `apps/ios/Researcher.xcodeproj` on macOS. Configure public URLs and the anon key in `apps/ios/Config.xcconfig`, set your bundle ID and Apple development team, and enable Sign in with Apple. Target: iOS 18, iPhone and iPad. No private key belongs in the app.

The complete project is committed. To regenerate after adding Swift files, run `python scripts/xcode_project.py`. Native authentication uses Supabase's documented HTTP endpoints with Apple nonce validation, session refresh, and Keychain storage. The REST client is small and isolated so it can be replaced with Supabase Swift without rewriting views.

## Validate

```sh
npm run typecheck
npm run lint
npm test
npm run format:check
npm run build
```

Tests include an embedded PostgreSQL instance for actual migration execution, RLS, cross-owner foreign keys, block enforcement, accepted connections, deletion cascades, and stale-write protection. The harness supplies the `auth.uid()` contract and roles; it does **not** replace Supabase integration testing. macOS CI compiles the app and runs Swift core tests. That CI has not been executed from this Windows workspace.

Live metadata smoke test (network required): `node --import tsx scripts/live-smoke.ts`. It makes one bounded search per provider; no personal data or credentials are printed.

## Repository

- `apps/ios`: native app, SwiftData cache, PDFKit reader, Xcode project and Swift core tests.
- `apps/web`: public landing, legal drafts and legacy account management.
- `apps/research`: authenticated discovery, search, reader, library, following, news, connections, messaging and settings.
- `services/api`: Fastify routes, Supabase authorization, encrypted Zotero connector.
- `services/ingestion`: bounded cursor-based ingestion command.
- `packages`: shared contracts, citation/ranking utilities, provider adapters.
- `supabase`: migrations and pgTAP policy checks.
- `tests`: unit, HTTP and PostgreSQL authorization tests.
- `docs`: architecture, API contract, threat model, deployment and release gates.

## Integrations

Live PubMed, OpenAlex and Crossref adapters are implemented and smoke-tested. Unpaywall requires its configured email. Zotero requires a user-created personal-library read/write API key and a server encryption key; no simulated OAuth or references. Institution routes require deployment configuration and agreements. Official NIH/NSF news feeds and Europe PMC structured open-access text are integrated with explicit source-failure states. ORCID OAuth, Mendeley and additional source adapters are not implemented.

Provider documentation and limitations are recorded in [docs/architecture/providers.md](docs/architecture/providers.md). Do not interpret metadata or access links as license grants, peer-review verification, or medical advice.
