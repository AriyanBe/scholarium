"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { citation, type Paper } from "../../../packages/shared-types/src/index";
import { safeExternalURL } from "../../../packages/shared-types/src/web";
import { database, download } from "../lib/client";
import { Empty, Heading, useAction } from "./common";
import { NotePreview } from "./reader-note";
import { readerLink, rememberPaper } from "./paper-card";
import { ProjectInvitations, ProjectTeam } from "./project-team";
import { ProjectResearchSnapshots } from "./project-research-snapshots";
import { useUser } from "./session";

type Project = {
  id: string;
  user_id: string;
  title: string;
  description: string;
  archived: boolean;
  revision: number;
};
const kinds = [
  "paper",
  "collection",
  "question",
  "note",
  "figure",
  "dataset",
  "code",
  "task",
  "milestone",
] as const;
type Kind = (typeof kinds)[number];
type ProjectEntry = {
  id: string;
  kind: Kind;
  title: string;
  body: string;
  url: string | null;
  due_date: string | null;
  done: boolean;
  revision: number;
  updated_at: string;
  saved_papers: { metadata: Paper; status: string } | null;
  collections: { name: string } | null;
};
const entryColumns =
  "id,kind,title,body,url,due_date,done,revision,updated_at,saved_papers(metadata,status),collections(name)";
const pageSize = 30;
const projectColumns = "id,user_id,title,description,archived,revision";

export function Projects({ initialProject, initialEntry }: { initialProject?: string; initialEntry?: string }) {
  const router = useRouter();
  const user = useUser().id;
  const [projects, setProjects] = useState<Project[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [open, setOpen] = useState<Project | null>(null);
  const [loaded, setLoaded] = useState(false);
  const action = useAction();

  async function load(nextPage: number) {
    const { data, error } = await database()
      .from("research_projects")
      .select(projectColumns)
      .order("updated_at", { ascending: false })
      .order("id")
      .range(nextPage * pageSize, (nextPage + 1) * pageSize);
    if (error) throw error;
    setProjects(data.slice(0, pageSize));
    setHasMore(data.length > pageSize);
    setPage(nextPage);
    setLoaded(true);
  }
  useEffect(() => {
    if (!initialProject) {
      void action.run(() => load(0));
      return;
    }
    const controller = new AbortController();
    void action.run(async () => {
      const { data, error } = await database().from("research_projects").select(projectColumns)
        .eq("id", initialProject).abortSignal(controller.signal).maybeSingle();
      if (controller.signal.aborted) return;
      if (error || !data) throw Error("This project is unavailable. Return to the project list.");
      setOpen(data);
    });
    return () => controller.abort();
  }, []);
  function leaveProject() {
    if (initialProject) {
      router.push("/projects");
      return;
    }
    setOpen(null);
    void action.run(() => load(0));
  }
  return (
    <>
      <Heading eyebrow="RESEARCH ORGANIZATION" title="Projects">
        Keep questions, evidence and milestones together.
      </Heading>
      {action.status}
      {initialProject && !open && <Link href="/projects">Return to project list</Link>}
      {open && open.user_id !== user ? (
        <section className="form-section">
          <button onClick={leaveProject}>Back to projects</button>
          <h2>{open.title}</h2>
          <p className="project-description">{open.description}</p>
          <ProjectTeam
            key={open.id}
            project={open.id}
            projectOwner={open.user_id}
            revision={open.revision}
            onExit={leaveProject}
          />
        </section>
      ) : open ? (
        <ProjectDashboard
          key={open.id}
          project={open}
          onChange={setOpen}
          onBack={leaveProject}
          initialEntry={initialEntry}
        />
      ) : initialProject ? null : (
        <>
          <ProjectInvitations onChanged={() => load(0)} />
          <form
            className="form-section"
            onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              const title = String(values.get("title") ?? "").trim();
              const description = String(
                values.get("description") ?? "",
              ).trim();
              if (!title) return;
              void action.run(async () => {
                const { data, error } = await database()
                  .from("research_projects")
                  .insert({ title, description })
                  .select(projectColumns)
                  .single();
                if (error) throw error;
                setOpen(data);
              });
            }}
          >
            <h2>New private project</h2>
            <label>
              Title
              <input name="title" maxLength={200} required />
            </label>
            <label>
              Description
              <textarea name="description" maxLength={12000} />
            </label>
            <button disabled={action.busy}>Create project</button>
          </form>
          {loaded && !projects.length && (
            <Empty title="No projects yet.">
              Create a project to organize your research.
            </Empty>
          )}
          <ul className="project-list">
            {projects.map((project) => (
              <li key={project.id}>
                <button type="button" onClick={() => setOpen(project)}>
                  {project.title}
                  {project.archived ? " (archived)" : ""}
                  {project.user_id !== user ? " · Shared" : ""}
                </button>
              </li>
            ))}
          </ul>
          {(page > 0 || hasMore) && (
            <div className="button-row">
              <button
                disabled={!page || action.busy}
                onClick={() => void action.run(() => load(page - 1))}
              >
                Previous projects
              </button>
              <button
                disabled={!hasMore || action.busy}
                onClick={() => void action.run(() => load(page + 1))}
              >
                Next projects
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function ProjectDashboard({
  project,
  onChange,
  onBack,
  initialEntry,
}: {
  project: Project;
  onChange(project: Project): void;
  onBack(): void;
  initialEntry?: string;
}) {
  const [entries, setEntries] = useState<ProjectEntry[]>([]);
  const [kind, setKind] = useState<Kind>("question");
  const [options, setOptions] = useState<{ id: string; label: string }[]>([]);
  const [query, setQuery] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [editing, setEditing] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const action = useAction();
  const linkKind = kind === "paper" || kind === "collection";
  const scheduled = kind === "task" || kind === "milestone";
  const resource = kind === "figure" || kind === "dataset" || kind === "code";

  async function load(nextPage: number) {
    const { data, error } = await database()
      .from("project_entries")
      .select(entryColumns)
      .eq("project_id", project.id)
      .not("kind", "in", "(graph,comparison)")
      .order("updated_at", { ascending: false })
      .order("id")
      .range(nextPage * pageSize, (nextPage + 1) * pageSize);
    if (error) throw error;
    const items = data.slice(0, pageSize) as unknown as ProjectEntry[];
    if (nextPage === 0 && initialEntry && !items.some(({ id }) => id === initialEntry)) {
      const target = await database().from("project_entries").select(entryColumns)
        .eq("project_id", project.id).eq("id", initialEntry).maybeSingle();
      if (target.error) throw target.error;
      if (target.data) items.unshift(target.data as unknown as ProjectEntry);
    }
    setEntries(items);
    setHasMore(data.length > pageSize);
    setPage(nextPage);
    setLoaded(true);
  }
  useEffect(() => {
    void action.run(() => load(0));
  }, []);
  useEffect(() => {
    if (!loaded) return;
    if (initialEntry) document.getElementById("project-entry-" + initialEntry)?.focus();
    else if (location.hash === "#project-bibliography") document.getElementById("project-bibliography")?.focus();
  }, [loaded, initialEntry]);
  useEffect(() => {
    if (!linkKind) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        const table = kind === "paper" ? "saved_papers" : "collections";
        const searchField = kind === "paper" ? "metadata->>title" : "name";
        const { data, error } = await database()
          .from(table)
          .select(
            kind === "paper" ? "id,label:metadata->>title" : "id,label:name",
          )
          .ilike(searchField, `%${query.replace(/[\\%_]/g, "\\$&")}%`)
          .order("id")
          .limit(25)
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) setLookupError("Could not load your library records.");
        else {
          setLookupError("");
          setOptions(data as { id: string; label: string }[]);
        }
      })().catch(() => {
        if (!controller.signal.aborted)
          setLookupError("Could not load your library records.");
      });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [kind, linkKind, query]);
  async function update(
    changes: Partial<Pick<Project, "title" | "description" | "archived">>,
  ) {
    const { data, error } = await database()
      .from("research_projects")
      .update(changes)
      .eq("id", project.id)
      .eq("revision", project.revision)
      .select(projectColumns)
      .maybeSingle();
    if (error) throw error;
    if (!data)
      throw Error(
        "This project changed elsewhere. Reopen it to see the latest version.",
      );
    onChange(data);
    setEditing(false);
  }
  return (
    <section className="form-section">
      <button type="button" onClick={onBack}>
        Back to projects
      </button>
      <h2>{project.title}</h2>
      {project.archived && <p className="eyebrow">ARCHIVED</p>}
      <p className="project-description">{project.description}</p>
      {action.status}
      <div className="button-row">
        <button
          type="button"
          aria-expanded={editing}
          onClick={() => setEditing(!editing)}
        >
          Edit project
        </button>
        <button
          type="button"
          disabled={action.busy}
          onClick={() =>
            void action.run(() => update({ archived: !project.archived }))
          }
        >
          {project.archived ? "Unarchive" : "Archive"}
        </button>
        <button
          type="button"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              const { data, error } = await database().rpc(
                "duplicate_research_project",
                { source: project.id },
              );
              if (error) throw error;
              const copy = await database()
                .from("research_projects")
                .select(projectColumns)
                .eq("id", data)
                .single();
              if (copy.error) throw copy.error;
              onChange(copy.data);
            })
          }
        >
          Duplicate
        </button>
        <button
          type="button"
          className="danger"
          disabled={action.busy}
          onClick={() => {
            if (
              !confirm(
                "Delete this project and its shared items? Personal library records will remain available.",
              )
            )
              return;
            void action.run(async () => {
              const { data, error } = await database()
                .from("research_projects")
                .delete()
                .eq("id", project.id)
                .eq("revision", project.revision)
                .select("id")
                .maybeSingle();
              if (error) throw error;
              if (!data)
                throw Error(
                  "This project changed elsewhere. Reopen it to review before deleting.",
                );
              onBack();
            });
          }}
        >
          Delete project
        </button>
      </div>
      {editing && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            void action.run(() =>
              update({
                title: String(values.get("title")).trim(),
                description: String(values.get("description")),
              }),
            );
          }}
        >
          <label>
            Project title
            <input
              name="title"
              defaultValue={project.title}
              maxLength={200}
              required
            />
          </label>
          <label>
            Description
            <textarea
              name="description"
              defaultValue={project.description}
              maxLength={12000}
            />
          </label>
          <button disabled={action.busy}>Save changes</button>
        </form>
      )}
      <ProjectTeam
        project={project.id}
        projectOwner={project.user_id}
        revision={project.revision}
        onExit={onBack}
      />
      <h3>Add private project entry</h3>
      <form
        key={kind}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = new FormData(form);
          const url = resource
            ? safeExternalURL(String(values.get("url")))
            : null;
          void action.run(async () => {
            if (resource && !url)
              throw Error("Enter an HTTPS link without embedded credentials.");
            const { error } = await database()
              .from("project_entries")
              .insert({
                project_id: project.id,
                kind,
                title: linkKind ? "" : String(values.get("title")).trim(),
                body: linkKind ? "" : String(values.get("body") ?? ""),
                url,
                saved_paper_id: kind === "paper" ? values.get("record") : null,
                collection_id:
                  kind === "collection" ? values.get("record") : null,
                due_date: scheduled ? values.get("due_date") || null : null,
              });
            if (error) throw error;
            form.reset();
            setQuery("");
            await load(0);
          }, "Added to project.");
        }}
      >
        <label>
          Entry type
          <select
            value={kind}
            onChange={(event) => {
              setOptions([]);
              setQuery("");
              setLookupError("");
              setKind(event.target.value as Kind);
            }}
          >
            {kinds.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        {linkKind ? (
          <>
            <label>
              Find in your library
              <input
                value={query}
                maxLength={100}
                onChange={(event) => {
                  setOptions([]);
                  setQuery(event.target.value);
                }}
              />
            </label>
            <label>
              Library record
              <select name="record" required defaultValue="">
                <option value="">
                  Choose {kind === "paper" ? "a paper" : "a collection"}
                </option>
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            {lookupError && <p role="alert">{lookupError}</p>}
          </>
        ) : (
          <>
            <label>
              Title
              <input name="title" maxLength={200} required />
            </label>
            <label>
              Details
              <textarea name="body" maxLength={12000} />
            </label>
            {scheduled && (
              <label>
                Due date
                <input name="due_date" type="date" />
              </label>
            )}
            {resource && (
              <label>
                Resource URL
                <input name="url" type="url" maxLength={2048} required />
              </label>
            )}
          </>
        )}
        <button disabled={action.busy}>Add {kind}</button>
      </form>
      <h3>Private project activity</h3>
      {loaded && !entries.length && (
        <p className="muted">Entries will appear here when you add them.</p>
      )}
      {entries.map((entry) => {
        const paper = entry.saved_papers?.metadata;
        const href = safeExternalURL(entry.url);
        return (
          <article key={entry.id} className="annotation" id={"project-entry-" + entry.id} tabIndex={-1}>
            <p className="eyebrow">
              {entry.kind} · {new Date(entry.updated_at).toLocaleDateString()}
            </p>
            <h4>
              {paper ? (
                <Link
                  href={readerLink(paper)}
                  onClick={() => rememberPaper(paper)}
                >
                  {paper.title}
                </Link>
              ) : href ? (
                <a href={href} target="_blank" rel="noreferrer">
                  {entry.title} ↗
                </a>
              ) : (
                entry.collections?.name || entry.title
              )}
            </h4>
            {entry.saved_papers && (
              <p>
                Reading status: {entry.saved_papers.status.replaceAll("_", " ")}
              </p>
            )}
            {entry.body &&
              (entry.kind === "note" ? (
                <NotePreview source={entry.body} />
              ) : (
                <p>{entry.body}</p>
              ))}
            {entry.due_date && (
              <p>
                Due <time dateTime={entry.due_date}>{entry.due_date}</time>
              </p>
            )}
            <div className="button-row">
              {(entry.kind === "task" || entry.kind === "milestone") && (
                <button
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      const { data, error } = await database()
                        .from("project_entries")
                        .update({ done: !entry.done })
                        .eq("id", entry.id)
                        .eq("revision", entry.revision)
                        .select("id")
                        .maybeSingle();
                      if (error) throw error;
                      if (!data)
                        throw Error(
                          "This item changed elsewhere. Reopen the project to refresh it.",
                        );
                      await load(page);
                    })
                  }
                >
                  {entry.done ? "Reopen item" : "Mark complete"}
                </button>
              )}
              <button
                type="button"
                disabled={action.busy}
                onClick={() => {
                  if (!confirm("Remove this entry from the project?")) return;
                  void action.run(async () => {
                    const { data, error } = await database()
                      .from("project_entries")
                      .delete()
                      .eq("id", entry.id)
                      .eq("revision", entry.revision)
                      .select("id")
                      .maybeSingle();
                    if (error) throw error;
                    if (!data)
                      throw Error(
                        "This item changed elsewhere. Reopen the project to refresh it.",
                      );
                    await load(0);
                  });
                }}
              >
                Remove project entry
              </button>
            </div>
          </article>
        );
      })}
      {(page > 0 || hasMore) && (
        <div className="button-row">
          <button
            disabled={!page || action.busy}
            onClick={() => void action.run(() => load(page - 1))}
          >
            Newer entries
          </button>
          <button
            disabled={!hasMore || action.busy}
            onClick={() => void action.run(() => load(page + 1))}
          >
            Older entries
          </button>
        </div>
      )}
      <ProjectResearchSnapshots project={project.id} />
      <h3 id="project-bibliography" tabIndex={-1}>Bibliography</h3>
      <p>Download citations for papers linked directly to this project.</p>
      <div className="button-row">
        {(["bibtex", "ris"] as const).map((format) => (
          <button
            key={format}
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const references: string[] = [];
                for (let offset = 0; ; offset += 200) {
                  const { data, error } = await database()
                    .from("project_entries")
                    .select("saved_papers(metadata)")
                    .eq("project_id", project.id)
                    .eq("kind", "paper")
                    .order("id")
                    .range(offset, offset + 199);
                  if (error) throw error;
                  for (const row of data as unknown as {
                    saved_papers: { metadata: Paper } | null;
                  }[])
                    if (row.saved_papers)
                      references.push(
                        citation(row.saved_papers.metadata, format),
                      );
                  if (references.length > 5000)
                    throw Error(
                      "Project bibliographies support up to 5,000 papers per download.",
                    );
                  if (data.length < 200) break;
                }
                if (!references.length)
                  throw Error(
                    "Link a paper before exporting the bibliography.",
                  );
                download(
                  `researcher-project.${format === "bibtex" ? "bib" : "ris"}`,
                  references.join("\n\n"),
                );
              })
            }
          >
            {format === "bibtex" ? "Download BibTeX" : "Download RIS"}
          </button>
        ))}
      </div>
    </section>
  );
}
