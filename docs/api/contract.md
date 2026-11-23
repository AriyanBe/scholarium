# API contract v1

JSON over HTTPS. Errors: `{error: string}`. Authenticated endpoints require `Authorization: Bearer <Supabase access token>`; invalid or expired tokens return 401. Rate limiting returns 429. Integration configuration gaps return 503. Invalid input returns 400. Provider search failures appear in `warnings`, never fabricated records.

- `GET /health`: process health, not dependency readiness.
- `GET /v1/search?q=...&yearFrom=2020&openAccess=true`: `{papers, warnings}`; bounded live federation.
- `GET /v1/onboarding` and `POST /v1/onboarding` read and complete the authenticated caller's profile. Profile schema and Auth outages return a safe 503 with an actionable error code. Protected routes require completed onboarding.
- `GET /v1/feed?page=1` returns authenticated preference-based results with explanation strings and a nullable `nextPage`. Results use a bounded provider candidate set.
- `GET /v1/workspace` returns private dashboard widgets, the current reading-history preference, and keys for unavailable widgets.
- `GET /v1/workspace-search?q=...&group=notes` searches the caller's authorized workspace. The optional group limits results to papers, projects, notes, highlights, datasets, or bibliographies. Queries contain 2–120 characters and match literal text. Responses report unavailable groups and return up to eight items per group. Both workspace endpoints require completed onboarding and use `Cache-Control: private, no-store`.
- `GET /v1/paper?ref=...`: exact DOI/PMID/provider reference lookup for reader links; returns `{paper}` or 404.
- `GET /v1/fulltext?doi=...`: Europe PMC open-access structured paragraphs, source and license or explicit unavailability. No publisher proxy.
- `GET /v1/news`: official NIH/NSF headlines and source links with partial failure warnings.
- `GET /v1/directory?kind=author|journal&q=...`: live OpenAlex author/source directory for stable-ID following.
- `GET /v1/access?doi=...`: candidate authorized routes with provenance; no access guarantee.
- `GET /v1/pdf?doi=...`: authenticated DOI-only PDF retrieval. Returns a verified PDF payload as `application/pdf` with `Cache-Control: private, no-store`. The `X-Scholarium-PDF-Source` header contains URI-encoded JSON with `source`, `license`, and `version`. An unreachable or absent PDF returns 404 and leaves source links and manual import available. Concurrency and request limits can return 429.
- `GET /v1/citation?doi=...&format=ris|bibtex`: source-backed citation text.
- `POST /v1/zotero/connect`: `{apiKey}` validates scope/identity and encrypts token.
- `GET /v1/zotero/collections`: authenticated Zotero collections.
- `POST /v1/zotero/items`: `{paper, collectionKey?, writeToken}` creates a real reference; stable write token supports retry.
- `DELETE /v1/zotero`: disconnect; no remote data deletion.
- `GET /v1/account/export`: private JSON data export.
- `GET /v1/library-backup`: authenticated versioned JSON snapshot of private library data, capped at 8 MB.
- `POST /v1/library-backup-preview`: validates the backup and returns incoming counts and paper conflicts.
- `POST /v1/library-backup-restore`: validates the same format and atomically adds missing owner-scoped records.
- `DELETE /v1/account`: `{confirmation:"DELETE"}` and recently issued session required.

Supabase PostgREST exposes RLS-protected tables for libraries, profiles and preferences. RPC `accept_connection(request_id)` atomically accepts an inbound request. RPC `send_message(recipient,body,paper_id)` requires an accepted unblocked connection. All IDs are UUIDs except canonical external identifiers. Provider-specific Boolean semantics are not claimed to be equivalent.

Web clients additionally use private `research_follows`, `annotations`, and `reading_progress` records. `send_research_message(recipient,body,paper)` accepts a bounded paper snapshot through the same connection checks. Snapshots are sender-provided references, not provider verification. `save_library_item(paper,expected_revision,reading_status,tags,note)` rejects stale edits with a conflict. Mobile clients can reuse these contracts without changing the database identity model.
