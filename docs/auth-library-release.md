# Authentication and Library release checklist

## Staging first

Apply the additive profile_usernames migration to an isolated Supabase staging database before releasing username editing. It adds a nullable profile attribute, a format and reserved-name constraint, and a case-insensitive unique index. Existing generated usernames continue to resolve from immutable Auth IDs. Existing profile RLS governs updates. Disable the editor or roll back the application first if the migration is unavailable. Keep existing data and the column when rolling back the application.

## Provider setup

Configure each Vercel environment separately. A flag exposes a working integration after operator verification. All three default to off. No secrets belong in NEXT_PUBLIC variables.

1. Google: In Google Cloud configure the OAuth consent screen, then create a Web application OAuth client. Register the exact Supabase callback shown on the Google provider screen (for the existing project, https://bqldjuamliwqbuzdgtil.supabase.co/auth/v1/callback). Enter the client ID and secret in Supabase Authentication → Providers → Google. Publish the consent screen or allow staging test users. Set NEXT_PUBLIC_AUTH_GOOGLE=true and rebuild only the intended target.
2. ORCID: Register an ORCID public API client with the exact Supabase callback. Use sandbox credentials and the sandbox issuer for staging. In Supabase configure a custom OIDC provider with identifier custom:orcid, OpenID discovery for the appropriate issuer (https://orcid.org for production), the client ID, secret and openid scope. Confirm that the signed sub identifies the correct ORCID and that the project handles private or missing email claims safely. Never substitute an invented or unverified email. Leave NEXT_PUBLIC_AUTH_ORCID unset until these tests pass. Enable manual identity linking in Supabase to expose linking to signed-in users via Settings. A manually entered profile ORCID remains self-reported. Test existing verified-email identity behavior before allowing new signups. Never merge records by a name or a typed ORCID.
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
