# Web-first deployment (historical split-service guide)

The current target is [one Next.js deployment](unified-deployment.md). Do not provision a separate API or apply the already-deployed migrations using the old instructions below. This file is retained as architecture history.

Deploy three services from this monorepo: `apps/web` at the root domain, `apps/research` at the app subdomain, and the shared API at a private or HTTPS API origin. Keep `apps/ios` for future mobile development. Both Next.js projects must have access to the repository's shared packages.

Use the [pre-launch audit](pre-launch-audit.md) for the current hosted migration gap and release acceptance requirements.

1. Install dependencies at the repository root with `npm ci`.
2. Apply every Supabase migration in filename order, including `202611160001_web_application.sql` and `202611160002_explicit_function_grants.sql`. Back up an existing database before migration. Existing migrations are unchanged. The latter explicitly revokes Supabase's default anonymous function grants.
3. Set the API's `.env.example` variables, including Supabase URL, anon key, server-only service role key, and a strong integration encryption key for Zotero. Configure the exact app origin in `WEB_ORIGIN`.
4. Set `apps/research/.env.local` from its example. Only Supabase public URL and anon key belong in `NEXT_PUBLIC_*`. `RESEARCH_API_URL` is server-only and must point to the API. Public environment values are compiled into the Next.js build.
5. Configure Supabase Site URL as `https://app.YOUR_DOMAIN`, allowlist `/auth/callback` and `/auth/callback?recovery=1` on that origin, enable email confirmation, and configure SMTP. The client-only web app uses implicit email links so confirmation and recovery may open in the user's mail browser; URL fragments are never sent to the web server.
6. Set `NEXT_PUBLIC_APP_URL=https://app.YOUR_DOMAIN` for the landing site and `NEXT_PUBLIC_SITE_URL=https://YOUR_DOMAIN` for the research application. Build each with `npm run build -w apps/web` and `npm run build -w apps/research`. The landing is a static export; the app requires a Next.js Node runtime for its API bridge. Start the app with `npm run start -w apps/research` (port 3002).
7. Configure HTTPS, domain routing, monitoring, database backups and email delivery. Do not expose service keys or encryption keys to either frontend. Tune API per-IP rate limiting for the app bridge before serving a large deployment.

The manifest supports installation in compatible browsers. There is no offline service worker or offline library promise. PDF imports remain in browser memory; synchronized highlights require reopening the same PDF. Structured Europe PMC text omits figures, tables and equations; the original article stays linked.

## Release acceptance

Local integration checks: run `supabase start`, save `supabase status -o json` to the Git-ignored `.env.supabase-test.json`, then run `node --import tsx scripts/web-integration.ts`. The script accepts only `127.0.0.1`, creates disposable accounts, exercises real Auth/PostgREST and live provider search, and removes its test records. `supabase test db` checks deployed grants. The optional `--browser-account` flag retains one local test account and writes local development configuration; it refuses to overwrite non-local Supabase configuration. Never use that flag for a production deployment.

Use two separate browser profiles and actual accounts. Complete signup/email confirmation/login/recovery/signout; live search/open text/save/reload; collection membership; highlight/note/progress reload; journal and author follow/feed; private profile visibility; request/accept/share/message/block; export and recent-login deletion. Verify a third account cannot see private records. Verify both desktop and mobile layouts, keyboard navigation and screen-reader announcements. Connect a scoped Zotero key and verify a created item in the user's real library, then disconnect.

Institutions are administrator-configured HTTPS browser routes to supported library authentication. They do not imply federation or access entitlement. Register and test each institution's supported flow before advertising it. ORCID is currently self-reported, not OAuth-verified. News source failures appear in the UI without substitute headlines.
