# Security boundaries and release review

## Implemented controls

Supabase bearer tokens are validated by `auth.getUser` before private API operations. User queries carry the user's token to RLS; admin credentials are limited to ingestion, encrypted integration storage, and account deletion. RLS protects each private table. Composite collection foreign keys prevent attaching another user's saved paper or nesting under another user's collection. Direct writes to connection state and messages have no permissive policies; acceptance and messaging use constrained RPCs.

Relationship functions have pinned search paths and do not reveal connections between two unrelated users. Blocking removes access to conversations and prevents new messages. Connection requests and message bursts are bounded at the database, with additional API limits. Administrative integration tables are not client-readable even as ciphertext.

Zotero tokens use AES-256-GCM with a fresh nonce and owning-user ID as associated data. Session material is in iOS Keychain. No university password is collected. API logs omit query strings and redact authorization/cookie fields. Provider errors returned to clients are sanitized. A separate short-lived metadata cache never holds access tokens or private libraries.

Account deletion requires a recently signed-in session and explicit DELETE intent, then deletes the Auth identity with cascade cleanup. Export contains user-owned application data; it must never include integration tokens. Apple token revocation and backup retention policy remain release gates.

## Known boundaries and gaps

- Full end-to-end authorization against a deployed Supabase project is not yet executed. Embedded PostgreSQL tests cover SQL behavior, not Auth, PostgREST or email delivery.
- Limits are per-process; distributed coordination is required for multiple replicas. Database count-based abuse limits need transaction-level serialization for adversarial concurrent traffic.
- Browser sessions use Supabase client persistence. Host the site with strict deployment CSP, no third-party scripts, HTTPS and a validated origin. Final CSP needs a Next.js compatibility test.
- Metadata provider payloads are untrusted. The client renders abstract text, not remote HTML. Further provider schema validation and maximum response-size protection remain hardening tasks.
- Local library edits use revisions. Conflicts require explicit user choice. PDF annotations currently remain in the local PDF; they are **not yet synchronized** through the annotation table.
- Native account deletion includes local cache/PDF cleanup; this needs device testing. Apple token revocation remains required before App Store release. Other devices require session-revocation handling and cached-data cleanup.
- A block/report database is not a staffed moderation process. Configure response ownership, retention, and abuse escalation before public invitations.
- Encryption key rotation needs dual-key migration tooling. Back up keys separately and test recovery before accepting user tokens.
- No penetration test, WCAG audit, or device security audit has been performed.

Never publish the Supabase service-role key or integration encryption key in app bundles, web assets, logs, Git, or error messages. Never create a public bucket for licensed PDFs.
