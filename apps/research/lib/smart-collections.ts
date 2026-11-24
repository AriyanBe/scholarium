import { z } from "zod";
import { canonicalPaperId, type SavedPaper } from "../../../packages/shared-types/src/web";

export const smartModes = {
  all: "All saved papers",
  unread: "Unread",
  reading: "Currently reading",
  completed: "Completed in the last 30 days",
  cited: "At least 100 citations",
  notes: "Papers with notes",
  review: "Tagged for review",
  project: "Papers linked to a project",
} as const;

const filterSchema = z.object({
  mode: z.enum(Object.keys(smartModes) as (keyof typeof smartModes)[]),
  query: z.string().max(120),
  tag: z.string().max(120).optional(),
  status: z.enum(["all", "to_read", "reading", "finished", "archived"]),
  folder: z.string().uuid().or(z.literal("")),
  project: z.string().uuid().or(z.literal("")),
});
const savedViewSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(60),
  filter: filterSchema,
});

export type LibraryFilter = z.infer<typeof filterSchema>;
export type SavedLibraryView = z.infer<typeof savedViewSchema>;
type Progress = {
  paper_id: string;
  completed: boolean;
  mode: string;
  fraction: number;
  updated_at: string;
};
type ProjectEntry = {
  project_id: string;
  saved_paper_id: string | null;
  collection_id: string | null;
};
type Membership = { collection_id: string; saved_paper_id: string };
export const defaultLibraryFilter: LibraryFilter = {
  mode: "all",
  query: "",
  status: "all",
  folder: "",
  project: "",
};

export function readSavedViews(value: unknown) {
  return Array.isArray(value)
    ? value.slice(0, 20).flatMap((entry) => {
        const parsed = savedViewSchema.safeParse(entry);
        return parsed.success ? [parsed.data] : [];
      })
    : [];
}

export function libraryIndex(
  progress: Progress[],
  annotations: { paper_id: string }[],
  entries: ProjectEntry[],
  memberships: Membership[],
) {
  const folders = new Map<string, Set<string>>();
  for (const row of memberships) {
    const members = folders.get(row.collection_id) ?? new Set<string>();
    members.add(row.saved_paper_id);
    folders.set(row.collection_id, members);
  }
  const projects = new Map<
    string,
    { papers: Set<string>; folders: Set<string> }
  >();
  for (const row of entries) {
    const linked = projects.get(row.project_id) ?? {
      papers: new Set<string>(),
      folders: new Set<string>(),
    };
    if (row.saved_paper_id) linked.papers.add(row.saved_paper_id);
    if (row.collection_id) linked.folders.add(row.collection_id);
    projects.set(row.project_id, linked);
  }
  return {
    folders,
    projects,
    notes: new Set(annotations.map((item) => item.paper_id)),
    progress: new Map(progress.map((item) => [item.paper_id, item])),
  };
}

export function filterLibrary(
  papers: SavedPaper[],
  filter: LibraryFilter,
  index: ReturnType<typeof libraryIndex>,
  now = Date.now(),
) {
  const since = now - 30 * 86_400_000;
  const linkedProject = index.projects.get(filter.project);
  const query = filter.query.trim().toLowerCase();
  return papers.filter((paper) => {
    if(filter.tag && !paper.tags.includes(filter.tag)) return false;
    if (filter.status !== "all" && paper.status !== filter.status) return false;
    if (filter.folder && !index.folders.get(filter.folder)?.has(paper.id))
      return false;
    if (
      query &&
      ![paper.metadata.title, paper.note, ...paper.tags]
        .join(" ")
        .toLowerCase()
        .includes(query)
    )
      return false;
    if (filter.mode === "all") return true;
    if (filter.mode === "cited") return (paper.metadata.citations ?? 0) >= 100;
    if (filter.mode === "review")
      return paper.tags.some((tag) => tag.trim().toLowerCase() === "review");
    if (filter.mode === "project")
      return (
        !!linkedProject &&
        (linkedProject.papers.has(paper.id) ||
          [...linkedProject.folders].some((id) =>
            index.folders.get(id)?.has(paper.id),
          ))
      );
    const refs = new Set([
      paper.paper_id,
      canonicalPaperId(paper.metadata),
      paper.metadata.id,
    ]);
    if (filter.mode === "notes")
      return (
        !!paper.note.trim() || [...refs].some((ref) => index.notes.has(ref))
      );
    const progress = [...refs].flatMap((ref) => {
      const row = index.progress.get(ref);
      return row ? [row] : [];
    });
    const completed = progress.some((row) => row.completed);
    const started = progress.some(
      (row) => row.mode !== "abstract" || row.fraction > 0,
    );
    switch (filter.mode) {
      case "unread":
        return paper.status === "to_read" && !started && !completed;
      case "reading":
        return (
          !completed &&
          (paper.status === "reading" ||
            (paper.status === "to_read" && started))
        );
      case "completed":
        return progress.some(
          (row) => row.completed && Date.parse(row.updated_at) >= since,
        );
    }
  });
}
