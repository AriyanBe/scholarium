# Current direction

The [web-first architecture](web-first.md) supersedes the original client allocation below. `apps/research` is the primary client, `apps/web` is the public landing site, and SwiftUI is preserved for future iOS work. The shared API and Supabase security model remain in use.

# Scholarium architecture

Status: implementation in progress; not cleared for production.

The native iOS 18 SwiftUI application owns the research experience. A separate Next.js site presents the product and account recovery/deletion. TypeScript Fastify provides federated metadata search and privileged integration operations. Supabase Auth is the identity authority; PostgreSQL RLS enforces ownership even when clients call PostgREST directly. The API forwards the user's verified bearer token for user operations. Only ingestion and account deletion use server credentials.

## Trust boundaries

Personal identity is independent of institutional affiliation. Affiliation is never an entitlement. Institutional routes are administrator-configured HTTPS destinations, opened in the system authentication/browser context; passwords never enter Scholarium. Publisher links are routes, not guarantees of access. No backend fetches arbitrary PDF URLs. PDFs remain in the device sandbox and require explicit user import/retention authorization.

Metadata adapters preserve source identifiers and raw provenance. DOI and PMID identifiers are normalized; records without reliable common identifiers are not merged by title. A federated search returns partial results and per-provider failures. Initial ranking is deterministic and returns human-readable reasons. Search source results are not scientific evidence of validity; preprints and retraction notices remain labeled.

## Storage and synchronization

Postgres stores private libraries, annotations, connections and integration ciphertext. iOS SwiftData caches metadata and queues idempotent saves. Server revision checks prevent silent annotation overwrites. PDF binaries are local only. Keychain stores sessions; server AES-256-GCM protects Zotero API keys with user-bound associated data. The initial Zotero connector uses a user-created scoped API key, not an invented OAuth flow.

## Deployment

Run one API instance initially: rate limiting and provider throttling are process-local. Scale only after shared quota coordination is deployed. A scheduled ingestion command uses persisted cursors and a lease; no full-database crawling. Next.js exports a static showcase. macOS CI generates and compiles the Xcode project. No production domains, Apple identifiers, legal entity, institutional contracts or secrets are assumed.

## Release gates

Passing TypeScript checks does not establish iOS or database correctness. Run migration/RLS tests against local Supabase, compile on Xcode, exercise two-user flows, review licenses, configure signing/email/Apple callbacks, and validate accessibility on devices before release. See STATUS.md for per-feature evidence and gaps.
