# Authentication and Library release checklist

## Staging first

Apply the additive profile_usernames migration to an isolated Supabase staging database before releasing username editing. It adds a nullable profile attribute, a format and reserved-name constraint, and a case-insensitive unique index. Existing generated usernames continue to resolve from immutable Auth IDs. Existing profile RLS governs updates. Disable the editor or roll back the application first if the migration is unavailable. Keep existing data and the column when rolling back the application.

## Provider setup

Configure each Vercel environment separately. A flag exposes a working integration after operator verification. All three default to off. No secrets belong in NEXT_PUBLIC variables.

1. Google: In Google Cloud configure the OAuth consent screen, then create a Web application OAuth client. Register the exact Supabase callback shown on the Google provider screen (for the existing project, https://bqldjuamliwqbuzdgtil.supabase.co/auth/v1/callback). Enter the client ID and secret in Supabase Authentication → Providers → Google. Publish the consent screen or allow staging test users. Set NEXT_PUBLIC_AUTH_GOOGLE=true and rebuild only the intended target.
2. ORCID: Register an ORCID public API client with the exact Supabase callback. Use sandbox credentials and the sandbox issuer for staging. In Supabase configure a custom OIDC provider with identifier custom:orcid, OpenID discovery for the appropriate issuer (https://orcid.org for production), the client ID, secret and openid scope. Confirm that the signed sub identifies the correct ORCID and that the project handles private or missing email claims safely. Never substitute an invented or unverified email. Leave NEXT_PUBLIC_AUTH_ORCID unset until these tests pass. Settings reads the provider subject from Supabase Auth and validates the ORCID checksum. The old profile field remains legacy self-reported data. Linking uses an explicit consent button and the existing PKCE callback. Manual linking is a project-wide Supabase setting. Before approving it, test with separate staging accounts that a previously claimed ORCID cannot be linked a second time, private email does not cause an account merge, and unlinking the last identity is rejected. Keep the existing production security setting until those checks pass. Test existing verified-email identity behavior before allowing new signups. Never merge records by a name or a typed ORCID.
3. Phone: Configure a supported Supabase SMS provider such as Twilio in the staging project first. Set sender registration, permitted destination countries, a provider spending cap and abuse alerts. Configure Auth OTP expiry, server-side send and verification rate limits. Test using staging test numbers before live messages. Enable phone signups only after approval. Set NEXT_PUBLIC_AUTH_PHONE=true and rebuild. SMS delivery/resends, carrier registration and rented numbers may incur recurring or per-message charges. Client cooldown is supplementary to provider controls.
4. In each project's Auth redirect allowlist register the exact appropriate origin with /auth/callback, /auth/callback?oauth=1 and /auth/callback?recovery=1. Use a stable protected staging hostname and an isolated staging database. Do not allow arbitrary preview hostnames against production. OAuth initiation and callback share browser storage on the same origin. The authorization-code exchange uses PKCE. Google and ORCID credentials are server-side at Supabase.
5. Test new registration, existing account login, conflicting/withheld email, provider cancellation, expired codes, verified linking, SMS throttling and logout. Confirm the original user's UUID and saved data after linking. Verify Preview and Production independently before opening registration. No provider or billing changes are performed by the repository.

Google and ORCID login do not introduce a separate paid library dependency. Check current Supabase MAU quotas, ORCID client eligibility, and provider pricing before activation. [Supabase Google setup](https://supabase.com/docs/guides/auth/social-login/auth-google) · [ORCID OpenID](https://info.orcid.org/what-is-orcid/services/public-api/orcid-as-a-sign-in-option-to-your-system/) · [Supabase phone login](https://supabase.com/docs/guides/auth/phone-login)

## Capability inventory and roadmap

| Capability | Status and scope |
| --- | --- |
| Citation export | Implemented for BibTeX, RIS, APA and Vancouver. MLA missing. |
| Advanced search | Implemented for keyword and filters. Semantic search depends on provider configuration. |
| Saved searches | Implemented for authenticated users. Library filter presets are separate, browser-local views. |
| Research alerts | Depends on a scheduled discovery worker. |
| Corrections and retractions | Implemented for supported upstream metadata. Coverage depends on source records. |
| Research notebooks | Partial. Paper notes and project entries exist. No standalone cross-paper notebook editor. |
| Author and journal profiles | Partial. Author timelines and journal following exist. Journal detail pages remain limited. |
| Keyboard shortcuts | Implemented for the command palette, paper tabs and reader search. |
| Account data export and deletion | Implemented with authenticated export and recent-login deletion confirmation. |
| PWA installation | Partial. A manifest and icons exist. Offline capability and installation depend on the browser. |
| Changelog | Missing as a public product page. |
| Provider status | Partial. API health and upstream warnings exist. No historical public status dashboard. |
| Feedback and bugs | Partial. Contact email workflow exists. Delivery and ticket management require operator verification. |

Prioritize staging identity checks and worker monitoring first. Add an MLA fixture and licensed CSL style next, then journal profiles and notebook workflows if supported by user demand. Publish a changelog and provider incident history once an operator owns them.

## v1.0.1 acceptance evidence, November 24, 2026

The public full-text endpoint returned HTTP 500 for both PLOS controls before this release. Direct Europe PMC searches sometimes exceeded the application's 6.5-second provider deadline. PMC identifier conversion and the official licensed XML archive supplied independent results. The local patched adapter returned six sections for `10.1371/journal.pone.0000308` and twelve for `10.1371/journal.pmed.1000097`. The protected downloader retrieved 91,408 and 159,810 bytes respectively from PLOS.

Unpaywall reported closed status for all four incident DOIs. No tested route supplied their full PDF. For `10.1001/archneur.1991.00530210025011`, Crossref had no abstract while OpenAlex supplied one. For the Wiley monograph neither provider supplied an abstract. A missing repository record alone cannot establish publisher restrictions.

The notice endpoint returned HTTP 200 with an empty list for the nutrition DOI on the canonical domain and via the apex redirect. Direct Crossref queries returned zero matching notices for all six DOIs. Hosted environment variables and historical Vercel logs were unavailable for this check.

Before release, verify Settings linking and unlinking with dedicated staging ORCID accounts, including private email, an already-linked identity, and a final sign-in method. The local browser checks used identity fixtures. This release adds no schema migration or new credential.

## Production OAuth return path

A November 2026 cancellation trace reached Google and returned through Supabase. Supabase accepted the apex callback, but requesting the www callback returned to the apex homepage. The apex callback responds with HTTP 308 to www and preserves its query. The browser keeps the PKCE verifier and session in local storage on www. Preview always uses its own origin.

1. In Supabase Authentication → URL Configuration, register the exact www callback URLs for `/auth/callback?oauth=1`, `/auth/callback`, and `/auth/callback?recovery=1` before switching Site URL to `https://www.scholarium.app`. Retain the equivalent apex entries during the transition.
2. Set Vercel Production `NEXT_PUBLIC_AUTH_GOOGLE=true` and `NEXT_PUBLIC_SITE_URL=https://www.scholarium.app` at the next approved build. The existing apex setting is supported while the apex forwards to www. For Preview, register its exact HTTPS callbacks on the staging Supabase project.
3. In Google Auth Platform → Clients, register the exact Supabase Auth callback for the project. For production it is `https://bqldjuamliwqbuzdgtil.supabase.co/auth/v1/callback`. Confirm Audience allows the intended external users. Check publishing status and applicable scope restrictions with an account outside the test list. Never exchange a code or transfer a PKCE verifier manually.
4. For acceptance, an existing account should reopen its own workspace and library after refresh. A new account completes required onboarding before entering the workspace. Test cancellation, independent browser sessions, and sign-out separately.

## Google consent-screen branding

In the Google Cloud project that owns the client already configured in Supabase, open **Google Auth Platform → Branding**. Set the application name to **Scholarium** and upload the square Scholarium brand mark. Select a monitored support email that Google offers for this project. Set the developer contact to a monitored address. Set the homepage to `https://www.scholarium.app/`, privacy policy to `https://www.scholarium.app/privacy`, and terms to `https://www.scholarium.app/terms`. Add `scholarium.app` under Authorized domains and verify ownership in Google Search Console with a project owner/editor account. Save and submit brand verification in Verification Center when prompted. Confirm the result in a fresh Google consent session after approval.

The verified name and logo can improve the consent screen on the existing plan. Google may still display the Supabase hostname when identifying the redirect destination. Keep the existing web client and its authorized redirect URI `https://bqldjuamliwqbuzdgtil.supabase.co/auth/v1/callback`. A branded callback hostname is a separate Supabase custom-domain feature. [Google branding](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification) · [Supabase Google sign-in](https://supabase.com/docs/guides/auth/social-login/auth-google)

## Username availability and Zotero settings

The November 24 hosted Preview at `f2f10fc` enabled Check availability for a new name but returned a service error. Production still served the earlier shared-busy form. The availability query uses the backend role and requires column-level SELECT on profiles.id and profiles.username. Both permissions were absent on the hosted project. Apply `20261125045239_username_availability_read.sql` through the normal reviewed migration process before hosted acceptance. It grants only those columns to service_role and changes no records. The existing unique index still arbitrates competing saves. Verify with an authorized account by changing a name and restoring it in the same session.

The Zotero connection indicator checks only for the signed-in user's stored integration. A revoked provider key can still require reconnection. Logo source: [official Zotero brand assets](https://www.zotero.org/support/brand).
