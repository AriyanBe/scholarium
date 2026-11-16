# API contract v1

JSON over HTTPS. Errors: `{error: string}`. Authenticated endpoints require `Authorization: Bearer <Supabase access token>`; invalid or expired tokens return 401. Rate limiting returns 429. Integration configuration gaps return 503. Invalid input returns 400. Provider search failures appear in `warnings`, never fabricated records.

- `GET /health`: process health, not dependency readiness.
- `GET /v1/search?q=...&yearFrom=2020&openAccess=true`: `{papers, warnings}`; bounded live federation.
- `GET /v1/feed`: authenticated preference-based results with explanation strings.
- `GET /v1/access?doi=...`: candidate authorized routes with provenance; no access guarantee.
- `GET /v1/citation?doi=...&format=ris|bibtex`: source-backed citation text.
- `POST /v1/zotero/connect`: `{apiKey}` validates scope/identity and encrypts token.
- `GET /v1/zotero/collections`: authenticated Zotero collections.
- `POST /v1/zotero/items`: `{paper, collectionKey?, writeToken}` creates a real reference; stable write token supports retry.
- `DELETE /v1/zotero`: disconnect; no remote data deletion.
- `GET /v1/account/export`: private JSON data export.
- `DELETE /v1/account`: `{confirmation:"DELETE"}` and recently issued session required.

Supabase PostgREST exposes RLS-protected tables for libraries, profiles and preferences. RPC `accept_connection(request_id)` atomically accepts an inbound request. RPC `send_message(recipient,body,paper_id)` requires an accepted unblocked connection. All IDs are UUIDs except canonical external identifiers. Provider-specific Boolean semantics are not claimed to be equivalent.
