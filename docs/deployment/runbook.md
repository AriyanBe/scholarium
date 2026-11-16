# Deployment runbook

## Backend and database

1. Create a staging Supabase project in the approved region. Configure SMTP, email verification, recovery redirect and Apple audience. Use a permanent personal email as account identity.
2. Apply migrations with Supabase CLI. Run pgTAP and the two-user acceptance checklist. Set password minimum to 12 and configure Auth rate limits/captcha as appropriate for launch.
3. Generate a 32-byte encryption key in the deployment secret manager. Provide its base64 form as `INTEGRATION_ENCRYPTION_KEY`. Never store the value in Git or a command transcript.
4. Configure `SUPABASE_URL`, public anon key, server-only service-role key, provider contact/API settings, and `WEB_ORIGIN` using environment secrets.
5. Build API image: `docker build -f services/api/Dockerfile -t researcher-api .`. Terminate HTTPS at the platform ingress. Bind the container to its internal port 4000. Keep one replica until a shared limiter is implemented.
6. Health check `/health`. This is process health; add external checks for Auth, PostgreSQL and providers. Alert on repeated provider warnings, 5xx responses and ingestion failures without collecting research queries.
7. Run `npm run ingest` on a bounded schedule with a chosen `INGEST_QUERY`. The current worker is an initial cursor runner, not a complete incremental change-data pipeline; see STATUS. Do not schedule broad unbounded queries.

Rollback application image independently. Do not automatically reverse data migrations or drop user data. Test database backups and restore in a separate project.

## Website

Set public configuration at build time in `apps/web/.env.local` or CI environment. Run `npm run build -w apps/web` and host `apps/web/out` on static HTTPS hosting. The export uses trailing slashes and directory indexes, e.g. `/account/` → `/account/index.html`. Allow both `/account` and `/account/` in recovery redirects. Serve `404.html` for unknown paths. No wildcard rewrite to the hero page.

Use the same exact origin in API `WEB_ORIGIN`. Add HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and a tested CSP at the host. Configure `NEXT_PUBLIC_SITE_URL` to the actual domain; the example domain must never ship in production metadata. Set TestFlight URL only when a real invitation exists. The website does not contain the research app.

The Sites skill supplied design guidance; this workspace has not been registered or published to Sites hosting. No external production deployment was attempted.

## iOS / TestFlight

1. Open the committed Xcode project on macOS; compile and run native tests. Windows-generated project files are not proof of compilation.
2. Assign an owned bundle ID and development team, configure the Sign in with Apple capability and Supabase audiences, and set trusted HTTPS URLs in Config.xcconfig.
3. Supply an app icon, privacy manifest reviewed for actual required-reason API usage, signed entitlements, support URL, final legal text and privacy disclosures.
4. Exercise all acceptance flows on iPhone and iPad in light/dark mode, large text, VoiceOver and poor connectivity. Test session expiry and stale revisions on two devices.
5. Archive and validate in Xcode, then distribute to internal TestFlight. No signing identity, provisioning profile, App Store Connect account, or TestFlight link has been configured in this repository.

Universal links and APNs are not yet wired. Do not add placeholder domains or claim notifications work. Institution-specific SSO requires approved redirect URIs, federation metadata, contracts and entitlement mapping; the initial directory only opens explicitly configured approved routes.
