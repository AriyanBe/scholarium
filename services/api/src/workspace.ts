import type { ApiRouter, ApiRequest } from "./transport.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  normalizeDOI,
  paperSchema,
} from "../../../packages/shared-types/src/index.js";
import {
  workspaceGroups,
  type WorkspaceDashboard,
  type WorkspaceGroup,
  type WorkspaceItem,
  type WorkspaceSearch,
  type WorkspaceWidget,
} from "../../../packages/shared-types/src/workspace.js";

type Auth = (
  request: ApiRequest,
) => Promise<{ db: SupabaseClient; user: { id: string } }>;
type QueryResult = PromiseLike<{ data: any[] | null; error: unknown }>;
const projectHref = (id: string, entry?: string) =>
  "/projects?" +
  new URLSearchParams({ project: id, ...(entry ? { entry } : {}) });
const readerHref = (ref: string, annotation?: string) =>
  "/reader?" +
  new URLSearchParams({ ref, ...(annotation ? { annotation } : {}) });
const short = (value: unknown, size = 230) =>
  typeof value === "string"
    ? value.trim().replace(/\s+/g, " ").slice(0, size)
    : "";
const limit = 8;

export function workspacePattern(query: string) {
  return "%" + query.replace(/[\\%_]/g, "\\$&") + "%";
}

function excerpt(value: string, query: string) {
  const text = short(value, 12000);
  const match = text.toLowerCase().indexOf(query.toLowerCase());
  if (match < 75) return short(text);
  const start = match - 45;
  const end = Math.min(text.length, start + 230);
  return "…" + text.slice(start, end) + (end < text.length ? "…" : "");
}

function publication(
  ref: string,
  value: unknown,
  detail?: string,
): WorkspaceItem {
  const paper = paperSchema.safeParse(value);
  return {
    id: ref,
    title: paper.success ? short(paper.data.title) : short(ref),
    detail: detail ?? (paper.success ? short(paper.data.journal) : undefined),
    href: readerHref(ref),
    ...(paper.success ? { paper: paper.data } : {}),
  };
}

async function collect<K extends string>(
  sources: [K, QueryResult, (row: any) => WorkspaceItem | null][],
) {
  const widgets: Partial<Record<K, WorkspaceItem[]>> = {};
  const unavailable = new Set<K>();
  const responses = await Promise.all(
    sources.map(async ([key, query, map]) => {
      try {
        const { data, error } = await query;
        return [
          key,
          error || !data
            ? null
            : data.map(map).filter((item): item is WorkspaceItem => !!item),
        ] as const;
      } catch {
        return [key, null] as const;
      }
    }),
  );
  for (const [key, items] of responses) {
    if (!items) {
      unavailable.add(key);
      continue;
    }
    const unique = new Map((widgets[key] ?? []).map((item) => [item.id, item]));
    for (const item of items)
      if (!unique.has(item.id)) unique.set(item.id, item);
    widgets[key] = [...unique.values()].slice(0, limit);
  }
  return { widgets, unavailable: [...unavailable] };
}

export async function dashboard(
  db: SupabaseClient,
  owner: string,
): Promise<WorkspaceDashboard> {
  const prefs = await db
    .from("user_preferences")
    .select("history_enabled")
    .eq("user_id", owner)
    .maybeSingle();
  const historyEnabled =
    prefs.error || !prefs.data ? null : Boolean(prefs.data.history_enabled);
  const today = new Date().toISOString().slice(0, 10);
  const progress = () =>
    db
      .from("reading_progress")
      .select("paper_id,paper,page,mode")
      .eq("user_id", owner)
      .not("paper", "is", null);
  const sources: [
    WorkspaceWidget,
    QueryResult,
    (row: any) => WorkspaceItem | null,
  ][] = [
    [
      "resume",
      progress()
        .eq("completed", false)
        .in("mode", ["full", "pdf"])
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(limit),
      (row) =>
        publication(
          row.paper_id,
          row.paper,
          row.mode === "pdf" ? `PDF · Page ${row.page + 1}` : "Full text",
        ),
    ],
    [
      "projects",
      db
        .from("research_projects")
        .select("id,title,user_id")
        .eq("archived", false)
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(limit),
      (row) => ({
        id: row.id,
        title: short(row.title),
        detail: row.user_id === owner ? undefined : "Shared project",
        href: projectHref(row.id),
      }),
    ],
    [
      "milestones",
      db
        .from("project_entries")
        .select(
          "id,title,due_date,project_id,research_projects!inner(title,archived)",
        )
        .eq("user_id", owner)
        .eq("research_projects.archived", false)
        .eq("kind", "milestone")
        .eq("done", false)
        .gte("due_date", today)
        .order("due_date")
        .order("id")
        .limit(limit),
      (row) => ({
        id: row.id,
        title: short(row.title),
        detail: [row.due_date, short(row.research_projects?.title)]
          .filter(Boolean)
          .join(" · "),
        href: projectHref(row.project_id, row.id),
      }),
    ],
    [
      "notes",
      db
        .from("annotations")
        .select("id,paper_id,text")
        .eq("user_id", owner)
        .eq("kind", "note")
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(limit),
      (row) => ({
        id: row.id,
        title: short(row.text, 115) || "Paper note",
        href: readerHref(row.paper_id, row.id),
      }),
    ],
    [
      "alerts",
      db
        .from("notifications")
        .select("id,payload")
        .eq("user_id", owner)
        .eq("kind", "publication_alert")
        .is("read_at", null)
        .order("created_at", { ascending: false })
        .order("id")
        .limit(limit),
      (row) => {
        const payload = row.payload;
        const doi = normalizeDOI(payload?.targetDOI);
        const paper = paperSchema.safeParse(payload?.paper);
        return {
          id: row.id,
          title: short(payload?.type) || "Publication status update",
          detail: paper.success ? short(paper.data.title) : (doi ?? undefined),
          href: "/notifications",
        };
      },
    ],
    [
      "following",
      db
        .from("research_follows")
        .select("id,kind,provider_id,label")
        .eq("user_id", owner)
        .order("created_at", { ascending: false })
        .order("id")
        .limit(limit),
      (row) => ({
        id: row.id,
        title: short(row.label),
        detail: row.kind,
        href:
          row.kind === "author" && /^A\d+$/.test(row.provider_id)
            ? "/author?" + new URLSearchParams({ id: row.provider_id })
            : "/following",
      }),
    ],
  ];
  if (historyEnabled)
    sources.push([
      "recent",
      progress()
        .not("last_opened_at", "is", null)
        .order("last_opened_at", { ascending: false })
        .order("id")
        .limit(limit),
      (row) => publication(row.paper_id, row.paper),
    ]);
  const result = await collect(sources);
  return { ...result, historyEnabled };
}

export async function searchWorkspace(
  db: SupabaseClient,
  owner: string,
  query: string,
  group?: WorkspaceGroup,
): Promise<WorkspaceSearch> {
  const pattern = workspacePattern(query);
  const sources: [
    WorkspaceGroup,
    QueryResult,
    (row: any) => WorkspaceItem | null,
  ][] = [];
  const include = (key: WorkspaceGroup) => !group || group === key;
  if (include("papers")) {
    sources.push([
      "papers",
      db
        .from("saved_papers")
        .select("paper_id,metadata")
        .eq("user_id", owner)
        .ilike("metadata->>title", pattern)
        .order("id")
        .limit(limit),
      (row) => publication(row.paper_id, row.metadata),
    ]);
    sources.push([
      "papers",
      db
        .from("saved_papers")
        .select("paper_id,metadata")
        .eq("user_id", owner)
        .ilike("paper_id", pattern)
        .order("id")
        .limit(limit),
      (row) => publication(row.paper_id, row.metadata),
    ]);
  }
  if (include("projects")) {
    const projects = () =>
      db
        .from("research_projects")
        .select("id,title,description")
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(limit);
    for (const field of ["title", "description"])
      sources.push([
        "projects",
        projects().ilike(field, pattern),
        (row) => ({
          id: row.id,
          title: short(row.title),
          detail: excerpt(row.description, query),
          href: projectHref(row.id),
        }),
      ]);
  }
  for (const [key, kind] of [
    ["notes", "note"],
    ["highlights", "highlight"],
  ] as const) {
    if (include(key))
      sources.push([
        key,
        db
          .from("annotations")
          .select("id,paper_id,text")
          .eq("user_id", owner)
          .eq("kind", kind)
          .ilike("text", pattern)
          .order("updated_at", { ascending: false })
          .order("id")
          .limit(limit),
        (row) => ({
          id: row.id,
          title: excerpt(row.text, query),
          detail: short(row.paper_id),
          href: readerHref(row.paper_id, row.id),
        }),
      ]);
  }
  for (const [key, kind] of [
    ["notes", "note"],
    ["datasets", "dataset"],
  ] as const) {
    if (!include(key)) continue;
    const entries = () =>
      db
        .from("project_entries")
        .select("id,project_id,title,body,url")
        .eq("user_id", owner)
        .eq("kind", kind)
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(limit);
    const map = (row: any) => ({
      id: row.id,
      title: short(row.title),
      detail: excerpt(row.body || row.url || "", query),
      href: projectHref(row.project_id, row.id),
    });
    sources.push([key, entries().ilike("title", pattern), map]);
    sources.push([
      key,
      entries().ilike(key === "notes" ? "body" : "url", pattern),
      map,
    ]);
  }
  if (include("bibliographies"))
    sources.push([
      "bibliographies",
      db
        .from("research_projects")
        .select("id,title,project_entries!inner(id)")
        .eq("user_id", owner)
        .eq("project_entries.kind", "paper")
        .limit(1, { referencedTable: "project_entries" })
        .ilike("title", pattern)
        .order("id")
        .limit(limit),
      (row) => ({
        id: row.id,
        title: short(row.title),
        href: projectHref(row.id) + "#project-bibliography",
      }),
    ]);
  if (include("notes")) {
    const notes = () =>
      db
        .from("project_shared_items")
        .select("id,project_id,title,body")
        .eq("kind", "note")
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(limit);
    for (const field of ["title", "body"])
      sources.push([
        "notes",
        notes().ilike(field, pattern),
        (row) => ({
          id: row.id,
          title: short(row.title),
          detail: excerpt(row.body, query),
          href: projectHref(row.project_id) + "#shared-item-" + row.id,
        }),
      ]);
  }
  const { widgets: groups, unavailable } = await collect(sources);
  return { groups, unavailable };
}

export function registerWorkspace(app: Pick<ApiRouter, "get" | "post" | "delete">, auth: Auth) {
  app.get("/v1/workspace", async (request, reply) => {
    const { db, user } = await auth(request);
    reply.header("Cache-Control", "private, no-store");
    return dashboard(db, user.id);
  });
  app.get(
    "/v1/workspace-search",
    { config: { rateLimit: { max: 40, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const { db, user } = await auth(request);
      const { q, group } = z
        .object({
          q: z
            .string()
            .trim()
            .min(2)
            .max(120)
            .refine((value) => !value.includes("*")),
          group: z.enum(workspaceGroups).optional(),
        })
        .parse(request.query);
      reply.header("Cache-Control", "private, no-store");
      return searchWorkspace(db, user.id, q, group);
    },
  );
}
