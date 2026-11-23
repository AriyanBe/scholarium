# Unified deployment and low-cost hosting

**22 November decision.** The owner acquired `scholarium.app` and selected Vercel. Use the [Vercel release guide](vercel-deployment.md) for current configuration. The earlier comparison below records the original options.

Reviewed 17 November 2026. No provider/domain has been chosen or deployed. One Node.js Next.js process serves the public site at `/`, private workspace at `/workspace`, and API at `/api/v1/*`. `/v1/*` and `/health` are compatibility rewrites. Supabase remains the existing managed backend. No separately hosted Fastify process is required.

## Practical recommendation

Use a single ordinary Node.js host for the first private staging test. Prefer student-funded Heroku Basic **only after** validating the request deadline and memory budget; Render Free is an alternative for an explicitly experimental hobby deployment with cold starts. Neither is an unconditional production recommendation. Do not compromise DNS pinning or lower scientific features merely to fit a nominally free edge plan.

| Candidate | Cost and limits | Scholarium fit |
| --- | --- | --- |
| Cloudflare Workers with OpenNext | Free: 100,000 requests/day, 10 ms CPU, 128 MB isolate memory, 50 subrequests/request. Paid Workers still have 128 MB memory. | General Next.js support does not establish this application's compatibility. Current 100 MB buffered PDF retrieval, concurrent downloads, citation processing and Node HTTPS/DNS controls need a separate adapter proof. Not deployment-ready on Workers. Static Pages alone cannot host the API. |
| Heroku Basic with Student Pack | Basic is $7/month, 0.5 GB, always-on. The program advertises $13/month for 24 months; another help page still says 12 months. Verify the actual account entitlement/expiry and billing terms. | Ordinary Node runtime is the closest fit. Router requires the first response within 30 seconds; current discovery plus PDF retrieval can exceed that. Large concurrent PDFs also need memory testing. Credits may cover the one dyno, not unlimited addons or future use. |
| Render Free Node service | $0 instance; sleeps after 15 idle minutes and may take about a minute to restart. Monthly instance-hour, build and outbound quotas apply; the provider says Free is not for production. | Good private hobby/staging candidate, not an uptime promise. Test 100 MB downloads, memory and outbound PDF traffic against current acceptable-use and bandwidth policies. No persistent local disk assumption. |
| Vercel Hobby | Free-tier eligibility and quotas must be reviewed; do not assume donation support qualifies as personal noncommercial use. | Native Next.js support, but the 4.5 MB function payload limit conflicts with an 8 MB backup import. Streamed responses are exempt from the response-size limit, but not the request-size limit. Not full-feature compatible without additional changes/tests. |
| Single small Node VM/container | Provider-specific fixed monthly cost; no verified student allocation yet. | Most predictable runtime and network control. Requires OS/TLS/backup operational ownership. Use a fixed resource ceiling; no auto-scaling or paid addons by default. |

Sources: [Cloudflare Next.js](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Heroku pricing](https://www.heroku.com/pricing/), [student offer](https://www.heroku.com/github-students/), [Heroku timeout](https://devcenter.heroku.com/articles/request-timeout), [Render Free](https://render.com/docs/free), [Vercel function limits](https://vercel.com/docs/functions/limitations), [Hobby plan](https://vercel.com/docs/plans/hobby).

Name.com Student Pack supplies an eligible domain's first year, subject to availability and redemption. Check the actual TLD's renewal price, privacy terms and auto-renew setting before purchase. No domain was searched/purchased. [Name.com education instructions](https://www.name.com/support/articles/360036364834-signing-up-for-github-student-developer-pack).

Supabase Free lists 500 MB database, 1 GB file storage, 5 GB egress plus 5 GB cached egress, 50,000 monthly active users and a one-week inactivity pause. These are plan limits, not confirmation of this project's billing plan. Keep PDFs browser-memory-only; metadata, notes and existing Storage objects stay under current access rules. [Supabase pricing](https://supabase.com/pricing).

## Provider-neutral commands

```powershell
npm ci
npm run typecheck
npm run lint
npm test
npm run test:web
npm run build:unified
# Runtime environment supplied securely by the host:
npm start
```

For development: configure root `.env` and public `apps/research/.env.local` from their examples, then `npm run dev` at the repository root. It starts only Next.js on port 3002. `APP_PORT` overrides the development port. Production honors `PORT`; set `HOST=0.0.0.0` only when intentionally serving through the hosting edge. Local default binds loopback. The old `dev:api:legacy` script exists only for reference tests.

The root Dockerfile is an optional provider-neutral build recipe. `.dockerignore` excludes local env files and build outputs. Supply only public Supabase URL/publishable key/site URL as build arguments. Inject all privileged secrets at runtime. The image intentionally retains dependencies needed by Next's TypeScript configuration and the preserved test/reference code; container packaging still requires a final host-specific build/resource test.

## Environment and security

- Build-time public: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL` (the one public HTTPS origin).
- Runtime server-only: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, original `INTEGRATION_ENCRYPTION_KEY` (32 canonical base64-encoded bytes), optional provider keys/contact email.
- `RESEARCH_API_URL` is unused by the unified app. `NEXT_PUBLIC_APP_URL` is only legacy landing configuration. Do not copy those into new hosting configuration.
- `TRUSTED_CLIENT_IP_HEADER` defaults blank. Configure it only if the selected edge overwrites that header and direct access cannot bypass the edge. Authenticated limiter identities use Supabase validation, never decoded unverified JWT claims. Invalid bearers share the anonymous limit. Limits/caches are per instance, bounded in memory; start with one instance and add edge abuse controls before public traffic. No Redis requirement.
- `DONATION_URL` is optional, disabled by default, and accepts only HTTPS GitHub Sponsors or Ko-fi profile URLs. It appears only on About. Do not set it until donation activation is approved. No financial account or payment collection was activated.
- Separate public/private root layouts isolate styles and sessions. Public pages can be indexed; private layouts use noindex and APIs use no-store/noindex. RLS, not robots metadata, enforces privacy.

## Scheduling and lightweight operations

Keep notification/publication scans as a finite command: `node dist/services/ingestion/src/notify.js`. The existing database RPC deduplicates notifications and enforces opt-in. Do not run `--watch` in a request handler. Once the provider is chosen, use its short-lived scheduler or an explicitly configured GitHub Actions job with concurrency=1, timeout, minimal secret scope, and no untrusted PR inputs. No scheduled workflow or database cron was activated. Without a scheduler, manual scans remain available and the UI does not promise automatic delivery.

Monitor `/api/health`, safe structured status/latency logs and request IDs, Supabase security advisories, dependency alerts, provider 429s, storage/database size, outbound bytes and student-credit expiry. Health is liveness, not proof of provider or database readiness. Do not log tokens, private notes, raw provider errors, query strings or exports. Set low spending alerts and disable paid addons; alerts alone are not a hard spending cap. Test the chosen provider's quota-stop behavior explicitly.

## Approval-only launch steps

1. Choose host and domain; confirm student eligibility, expiry, renewal and spending safeguards.
2. Test the exact host runtime privately: memory, 100 MB PDF handling, slow providers, backup import size, cold starts, traffic limits and headers.
3. Configure approved HTTPS origin, Supabase callbacks and SMTP; prove actual inbox confirmation/recovery and account sign-in. Do not enable public registration yet.
4. Complete operator/contact/retention/legal text, accessibility and cross-browser QA, scoped Zotero acceptance, and background-job schedule acceptance.
5. Store encrypted backup and portable recovery package on separate independently accessible media; rehearse restored Auth/Storage APIs and record recovery timing.
6. Request final approval before public deployment, DNS, purchases, registration, or donations. No automatic migration is part of build/start.
