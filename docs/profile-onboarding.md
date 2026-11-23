# Profile onboarding and workspace appearance

Apply `20261116173739_profile_onboarding.sql` after the earlier workspace migrations and before starting the matching API and web builds. Use only local or staging targets for QA. The migration preserves profile and preference rows. It recognizes accounts that already have a nonblank name and at least one nonblank interest. The internal acceptance record distinguishes those accounts from people who acknowledge the Terms of Use and Privacy Notice during onboarding.

The app sends unconfirmed signups through Supabase's existing email confirmation flow when confirmation is enabled. Sign-in and confirmation continue into a profile check. Completed users enter the workspace, and incomplete users land on `/onboarding`. The same check applies to direct workspace links. Auth callbacks and recovery routes keep their existing entry points.

## Authorization

`GET /v1/onboarding` returns the caller's saved display name, interests, and completion status after verifying the bearer token with Supabase. `POST /v1/onboarding` accepts `displayName`, `interests`, and `acknowledged: true`. The shared validator normalizes whitespace and duplicate interests. The database independently checks lengths, uses the caller's identity, and saves both rows and the acknowledgement in one transaction. Retries keep the original acknowledgement and can repair missing profile or preference rows. Optional information remains editable in Settings and is self-reported.

The API checks completion for authenticated capabilities such as feeds, PDFs, library backups, and Zotero. Supabase restrictive policies add the same prerequisite to direct access to private research and collaboration rows. Existing ownership, privacy, and membership policies still apply. Public scholarly metadata, own-profile access, authentication, and account deletion have separate entry points.

Settings updates the sidebar from the display name returned by Supabase. Resetting recommendations preserves the required interests and clears journal preferences, follows, and optional personalization.

## Branding and manual QA

- The full wordmark and R mark are optimized copies of `Researcher-transparent.png` and `Researcher-logo-webicon.png`. Both Next.js apps serve a favicon, PNG icon, and Apple touch icon. The research manifest uses the corresponding 192 px and 512 px R icons.
- Hard-refresh both sites or open a fresh browser profile if the old icon remains cached. In browser developer tools, check the favicon and touch-icon links in the document head and verify they return images.
- Sign up with a disposable address on the local stack. Verify that confirmation is required when enabled, deep links lead to onboarding, the form can retry after an error, and successful completion opens the workspace. Sign out from both onboarding and the workspace and verify direct URLs require sign-in.
- In Settings, update the display name and check that the sidebar changes as soon as the save succeeds. Check formatting and long names at narrow widths.
- In desktop view, collapse with Enter or Space, reload, and check that the rail and settings/sign-out controls remain reachable. At mobile width, open the modal drawer and close it with Escape. Focus should return to the menu button.
- Cycle System, Light, Dark, and Sepia in Settings. Verify the shared canvas behind Appearance, Personal profile, and Interests & privacy, with section dividers visible. Check the reader and projects with the desktop rail expanded and collapsed.

## Local validation

The TypeScript checks, lint, production builds, and 49 automated tests passed. The disposable PostgreSQL replay passed 789 migration assertions and 11 RLS assertions with no PL/pgSQL lint findings. The production dependency audit reported zero advisories, and the artifact scan found no secret locations.

Local Supabase accepted an actual signup confirmation token and rejected password login before confirmation. The authenticated smoke test exercised API access before and after onboarding, direct RLS denial, repeat completion, and isolation between accounts. Browser QA checked the direct Settings redirect, onboarding submission, immediate profile-name updates, all four Settings themes, keyboard rail controls and reload persistence, the mobile drawer and its focus return, and favicon markup. Browser-based email delivery and recovery-link round trips, the Apple home-screen presentation, and a full accessibility audit remain manual checks.

The database gate also applies to native clients that use these Supabase tables and API routes. Incomplete native accounts can complete onboarding in the web app before continuing.
