# Scholarium on Vercel

Scholarium's production origin is `https://scholarium.app`. The landing page, private workspace and API share one Next.js deployment. This guide prepares the cutover. The owner approves the public release separately.

## Project settings

| Setting | Value |
| --- | --- |
| GitHub repository | `AriyanBe/Researcher` |
| Framework and root directory | Next.js, `apps/research` |
| Build inputs | Enable inclusion of source files outside the root directory. Shared packages, API handlers, lockfile and PDF worker script live there. |
| Install and build | The workspace's `vercel.json` runs `cd ../.. && npm ci --include=dev`, then runs the workspace `npm run build`. Keep the default Next.js output directory. |
| Runtime | Node 24.x, Fluid Compute, Node.js API functions. Select a function region close to the Supabase database. |
| Git deployments | Disabled in the versioned project config. Builds and starts do not apply database migrations. |

Create or link one project with deployment protection enabled for private preview acceptance. Confirm anonymous visitors cannot access the preview hostname before using QA accounts. Use an isolated Supabase project for previews, restrict who may deploy code with secrets, and leave production credentials out of untrusted branch builds. Linking or importing a repository can initiate a first deployment; perform that step with the intended protection settings. [Monorepo settings](https://vercel.com/docs/monorepos) · [Git configuration](https://vercel.com/docs/project-configuration/git-configuration)

## Environment

Enter values in Vercel's environment settings for each target. An exact staging origin with its own Auth redirects is needed for a private preview.

| Variable | Production value or source |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://scholarium.app` |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL` | `https://bqldjuamliwqbuzdgtil.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` | The same project's publishable key |
| `SUPABASE_SECRET_KEY` | Server only. Use the existing project secret via the protected environment settings. |
| `INTEGRATION_ENCRYPTION_KEY` | Server only. Use the existing Zotero encryption key, 32 bytes in canonical base64. Stored connections depend on this specific key. |
| `CONTACT_EMAIL`, `UNPAYWALL_EMAIL` | An operator-controlled contact for scholarly API requests |
| `OPENALEX_API_KEY`, `NCBI_API_KEY` | Existing provider credentials where available, server only |

Rebuild after changing public variables because Next.js embeds them during compilation. Keep optional donations and paid semantic search disabled until approved. Leave `TRUSTED_CLIENT_IP_HEADER` unset unless the edge's overwrite behavior has been verified. Application rate limits are per instance. Review account quotas, firewall controls, API costs and alerts before opening registration.

## Private preview acceptance

Use **Scholarium** as the Auth email sender display name and in any customized confirmation or recovery templates. Verify the delivered messages in the staging inbox before changing production settings.

1. Check `/api/health`, the landing page and the PDF worker asset. Verify anonymous denial at `/api/v1/workspace`. Sign in with a staging account and open its library and projects.
2. In staging Supabase Auth, allow the exact preview callback URLs for `/auth/callback` and `/auth/callback?recovery=1`. Configure staging SMTP and exercise both links through a real inbox. Verify session refresh, password update, logout, onboarding and cross-account isolation. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
3. Open a known accessible PDF larger than 4.5 MB. Verify attribution, last page, text search, annotation persistence, cancellation and function memory/duration under concurrent reads. Automatic retrieval validates a bounded PDF before streaming it to the client. Inspect Vercel function usage for slow upstream providers.
4. Export an authorized staging library with more than 4 MB of metadata. Preview and restore into a second disposable account twice, checking duplicate handling and privacy. Large imports are validated in the browser, previewed against the authenticated user's snapshot, then submitted to Supabase's existing transactional, RLS-protected RPC on explicit confirmation. Smaller imports still use the API. The file limit is 8,000,000 bytes. Account and library JSON exports use streamed responses. Custom clients sending a large POST directly to Vercel remain subject to the function request limit. [Vercel function limits](https://vercel.com/docs/functions/limitations)
5. Exercise a live Zotero save to a disposable collection with scoped credentials. Run the bounded notification scan against the staging database using `npm run notifications:scan`. Confirm opt-in, deduplication and provider quota behavior before configuring a single scheduled runner.
6. Complete mobile, keyboard, assistive-technology and load checks. Verify an off-device backup and isolated Auth/Storage service recovery using the [backup procedure](supabase-backup-procedure.md). Review operator contact and privacy disclosures.

## Approved public cutover

After staging sign-off and launch authorization, promote the reviewed commit with production-scoped variables. Set the Supabase Site URL to `https://scholarium.app` and allow the two exact production callback URLs above under that origin. Preserve approved native and local callbacks. Configure the verified SMTP sender. Add the apex domain to the Vercel project and use the DNS record values Vercel shows for this specific domain at the registrar. Preserve existing mail and verification records. Verify HTTPS certificate issuance, both email links, and the health and reader flows on the apex before opening registration. Keep the previous working deployment available for application rollback. Database recovery is a separate operator decision.

## Troubleshooting NEXT_OUTPUT_DIR_MISSING

Check the deployment commit and Root Directory first. Building at repository root creates two nested Next.js outputs and no top-level .next. Select apps/research, enable source files outside Root Directory, and turn off the Output Directory override. The unified build produces apps/research/.next/BUILD_ID and apps/research/.next/routes-manifest.json. NEXT_DIST_DIR is a local override. On Vercel the unified app uses .next. Missing Supabase settings affect authenticated requests. A privileged or malformed public key can separately fail configuration validation before the build finishes.

## Preview acceptance for publication feeds and account controls

Use a disposable Preview account. Open Home and Trending and inspect the authenticated requests to /api/v1/feed and /api/v1/trending in the browser Network tab. Record status, duration and X-Request-Id, then match the ID with the function logs. Keep authorization headers and personal feed contents out of reports. The client deadline is 18 seconds, including session lookup. A feed can contain partial results with provider warnings. Trending uses OpenAlex. Check OPENALEX_API_KEY, NCBI_API_KEY and CONTACT_EMAIL in the Preview environment by name and scope. Changes require a new deployment.

In Settings, verify that the username remains stable after changing the display name. Check mismatched new passwords and an incorrect current password, then change a disposable account's password and sign in again. Open Delete account and cancel. Only exercise permanent deletion on a dedicated disposable account in an isolated staging project. Both the confirmation word and the authenticated user's exact username are checked by the API.
