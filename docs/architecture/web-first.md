# Web-first architecture decision

Supersedes the original iOS-first product allocation. The original migrations, API routes and SwiftUI project are preserved.

- `apps/web`: public Next.js showcase, deployed at the root domain.
- `apps/research`: authenticated Next.js application, deployed independently at the app subdomain (local port 3002).
- `services/api`: shared Fastify API; mobile clients continue using the same v1 routes.
- Supabase Auth and PostgreSQL RLS remain the identity and authorization boundary. Client-side navigation gating is a usability measure, never the authorization boundary.
- `packages/shared-types`: paper model, citation functions, reader/library/follow contracts shared between the web client and backend. `packages/design/tokens.css` holds platform-neutral color and typography roles.
- Next's fixed-upstream `/api/v1/*` bridge forwards bearer tokens only to the configured backend. User queries and private responses are not cached at the proxy. Browser PostgREST calls carry the signed-in user's token; service-role credentials never enter either frontend.
- Authentication uses Supabase PKCE and refreshable browser sessions. Public pages and app sessions live on separate origins. Email recovery and confirmation return to the app's `/auth/callback` allowlisted URL.
- Reader PDFs are explicitly imported or fetched by the browser from legal access routes when CORS permits. The backend does not become an arbitrary URL or paywall proxy. PDF bytes stay in memory; annotations and progress synchronize to private tables. A file fingerprint scopes annotations to the exact document.
- Optional installation uses a web manifest, without a service worker caching private data. Offline synchronization is a later explicit feature rather than an unsupported promise.

Milestone order: authentication/discovery/search; integrated reader; library/following/integrations; private collaboration/settings; validation and deployment. Real Auth integration testing still requires a configured Supabase instance. Test fixtures must remain confined to tests.
