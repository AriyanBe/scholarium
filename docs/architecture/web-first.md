# Web-first architecture decision

Supersedes the original iOS-first product allocation. The original migrations, API routes and SwiftUI project are preserved.

- `apps/web`: public Next.js showcase, deployed at the root domain.
- `apps/research`: authenticated Next.js application, deployed independently at the app subdomain (local port 3002).
- `services/api`: shared Fastify API; mobile clients continue using the same v1 routes.
- Supabase Auth and PostgreSQL RLS remain the identity and authorization boundary. Client-side navigation gating is a usability measure, never the authorization boundary.
- `packages/shared-types`: paper model, citation functions, reader/library/follow contracts shared between the web client and backend. `packages/design/tokens.css` holds platform-neutral color and typography roles.
- Next's fixed-upstream `/api/v1/*` bridge forwards bearer tokens only to the configured backend. User queries and private responses are not cached at the proxy. Browser PostgREST calls carry the signed-in user's token; service-role credentials never enter either frontend.
- Authentication uses refreshable Supabase browser sessions. Because the research app is client-only, email confirmation and recovery use Supabase's implicit browser flow so links can open in the user's mail browser without a PKCE verifier from the initiating browser. Public pages and app sessions live on separate origins. Email recovery and confirmation return to the app's `/auth/callback` allowlisted URL.
- The PDF tab resolves a DOI through the authenticated Fastify endpoint. It checks Unpaywall, OpenAlex, Europe PMC and eligible PMC Cloud versions, plus supported PLOS publisher files. Downloads use pinned public IPv4 addresses with TLS hostname verification on each hop. PDF bytes stay in memory and manual import remains available. Annotations and progress synchronize to private tables. A file fingerprint scopes annotations to the exact document.
- Optional installation uses a web manifest, without a service worker caching private data. Offline synchronization is a later explicit feature rather than an unsupported promise.

Milestone order: authentication/discovery/search; integrated reader; library/following/integrations; private collaboration/settings; validation and deployment. Real Auth integration testing still requires a configured Supabase instance. Test fixtures must remain confined to tests.
