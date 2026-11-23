# Scholarium 3.0 workspace

The signed-in home page opens the workspace dashboard. Discover at `/discover` still provides the personalized scholarly feed. Dashboard widgets link to the existing reader, projects, settings, notes search, notification inbox, and follow management.

Use **Customize dashboard** to reorder or hide widgets. Recently viewed papers depend on the reading-history preference. Continue Reading uses incomplete PDF and full-text sessions. Upcoming milestones cover projects you own. The notes widget uses existing reader notes.

## Search and keyboard navigation

**Quick search** opens with Ctrl+K or Cmd+K. Use the arrow keys to move through results, Enter to navigate, and Escape to close it. The default scope searches authorized workspace records and page commands. The two public scopes send the query to scholarly metadata services. The full search page groups saved papers, projects, notes, highlights, linked datasets and private project bibliographies. It shows up to eight results per group. Use a group filter and a more specific term to narrow the result.

The API verifies the Supabase session and onboarding status before reading with the caller's Supabase client. Existing row-level security controls shared records, and the API also filters personal records by the authenticated user. Results are private and marked `no-store`. Fastify request logging omits query strings. Opening the full search page from the palette can put the search phrase in the browser URL.

## Smart collections

Use the **Smart collection** selector in Library with the existing text, status, and collection filters. Views use existing records without duplicating saved papers.

- **Unread** and **Currently reading** use saved status and the recorded reading session.
- **Completed in the last 30 days** uses the update date of completed reading sessions.
- **At least 100 citations** uses the citation count already stored on the reference. Papers with missing counts are excluded.
- **Papers with notes** includes library notes and personal reader notes.
- **Tagged for review** uses the `review` tag.
- **Papers linked to a project** includes directly linked saved papers and papers from linked collections in a project you own.

Dashboard layout, recent page commands, and up to 20 saved library filter presets are scoped to the account in browser storage. These settings are local to the browser. Content access still requires an authenticated session.

## Implementation files

- API and shared contracts in `services/api/src/app.ts`, `services/api/src/workspace.ts`, and `packages/shared-types/src/workspace.ts`.
- Routes in `apps/research/app/(workspace)/page.tsx`, `discover/page.tsx`, `workspace-search/page.tsx`, `projects/page.tsx`, and `library/page.tsx` under the workspace route group. Responsive styles are in `apps/research/app/globals.css`.
- UI and navigation in `apps/research/components/workspace-home.tsx`, `workspace-search.tsx`, `command-palette.tsx`, `shell.tsx`, `reader.tsx`, `projects.tsx`, and `project-team.tsx` under the components directory.
- Layout and filter helpers in `apps/research/lib/workspace.ts`, `smart-collections.ts`, and `client.ts` under the library directory.
- Regression tests in `tests/workspace-home.test.ts` and `tests/smart-collections.test.ts`.

## Staging and manual QA

Deploy the Next.js research app and Fastify API together after applying the existing migrations to staging. This workspace change adds no migration, dependency, or environment variable. Use [web deployment](web-deployment.md) for the existing configuration.

1. With two staging accounts, create an owned project, linked dataset and reader note in the first account. Check that its search can find them. Repeat the search as the second account. Invite the second account, share a single project note, then check that revocation removes that result.
2. Create an incomplete reading session and a future project milestone. Open both from the dashboard and verify position restoration and milestone navigation. Disable reading history and check Recently viewed.
3. Resize to a phone-width viewport. Change dashboard order and visibility, then reload. Open Quick search with the keyboard and with its button. Check result selection, Escape, and focus restoration in each theme.
4. In Library, filter by a linked project, a note, and a review tag. Save a combination of filters, reload, and reopen the saved view. Check that the filtered BibTeX and RIS exports contain the expected records.

Notebook entries and manuscripts need their own data model and user workflows. The dashboard and search have no notebook or manuscript results. Dedicated evidence matrices, calendar and task upgrades, timelines, submission tracking, full workspace backups, offline editing, and release-level load and accessibility testing remain on the roadmap.
