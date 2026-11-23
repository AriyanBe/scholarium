"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Folder, Download } from "lucide-react";
import type {
  SavedPaper,
  Collection,
} from "../../../../../../packages/shared-types/src/web";
import { citation } from "../../../../../../packages/shared-types/src/index";
import { allRows, database, download, savePaper } from "../../../../lib/client";
import { Heading, Empty, useAction } from "../../../../components/common";
import { PaperCard } from "../../../../components/paper-card";
import { LibraryBackup } from "../../../../components/library-backup";
import { ReferenceManager } from "../../../../components/reference-manager";
import { useUser } from "../../../../components/session";
import {
  defaultLibraryFilter,
  filterLibrary,
  libraryIndex,
  readSavedViews,
  smartModes,
  type LibraryFilter,
  type SavedLibraryView,
} from "../../../../lib/smart-collections";
export default function Page() {
  const viewKey = "researcher:library-views:" + useUser().id;
  const [filter, setFilter] = useState<LibraryFilter>(defaultLibraryFilter);
  const { query, status, folder, mode, project } = filter;
  const [views, setViews] = useState<SavedLibraryView[]>([]);
  const [viewName, setViewName] = useState("");
  const [viewMessage, setViewMessage] = useState("");
  const [currentView, setCurrentView] = useState("");
  const [projects, setProjects] = useState<{ id: string; title: string }[]>([]);
  const [smart, setSmart] = useState<{
    progress: Parameters<typeof libraryIndex>[0];
    notes: Parameters<typeof libraryIndex>[1];
    entries: Parameters<typeof libraryIndex>[2];
  } | null>(null);
  const [smartError, setSmartError] = useState(false);
  const [papers, setPapers] = useState<SavedPaper[]>([]),
    [collections, setCollections] = useState<Collection[]>([]),
    [items, setItems] = useState<
      { id: string; collection_id: string; saved_paper_id: string }[]
    >([]),
    [name, setName] = useState(""),
    [editing, setEditing] = useState<SavedPaper | null>(null),
    [note, setNote] = useState(""),
    [tags, setTags] = useState(""),
    [reading, setReading] = useState<SavedPaper["status"]>("to_read"),
    [remote, setRemote] = useState<SavedPaper | null>(null);
  const action = useAction();
  function changeFilter(change: Partial<LibraryFilter>) {
    setFilter((previous) => ({ ...previous, ...change }));
    setCurrentView("");
  }
  function storeViews(next: SavedLibraryView[]) {
    try {
      localStorage.setItem(viewKey, JSON.stringify(next));
      setViews(next);
      return true;
    } catch {
      setViewMessage("This browser could not save the view.");
      return false;
    }
  }
  async function load() {
    await action.run(async () => {
      const [rows, groups, members] = await Promise.all([
        allRows<SavedPaper>("saved_papers"),
        allRows<Collection>("collections"),
        allRows<{ id: string; collection_id: string; saved_paper_id: string }>(
          "collection_items",
        ),
      ]);
      setPapers(rows);
      setCollections(groups);
      setItems(members);
    });
  }
  async function loadSmart() {
    setSmartError(false);
    try {
      const [progress, notes, entries, availableProjects] = await Promise.all([
        allRows<Parameters<typeof libraryIndex>[0][number]>(
          "reading_progress",
          undefined,
          "paper_id,mode,fraction,completed,updated_at",
        ),
        allRows<{ paper_id: string }>(
          "annotations",
          { column: "kind", value: "note" },
          "paper_id",
        ),
        allRows<Parameters<typeof libraryIndex>[2][number]>(
          "project_entries",
          undefined,
          "project_id,saved_paper_id,collection_id",
        ),
        allRows<{ id: string; title: string }>(
          "research_projects",
          undefined,
          "id,title",
        ),
      ]);
      setSmart({ progress, notes, entries });
      setProjects(
        availableProjects.sort((first, second) =>
          first.title.localeCompare(second.title),
        ),
      );
    } catch {
      setSmartError(true);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    try {
      setViews(
        readSavedViews(JSON.parse(localStorage.getItem(viewKey) ?? "[]")),
      );
    } catch {}
  }, [viewKey]);
  const needsRelated = [
    "unread",
    "reading",
    "completed",
    "notes",
    "project",
  ].includes(mode);
  useEffect(() => {
    if (needsRelated && !smart) void loadSmart();
  }, [needsRelated]);
  const index = useMemo(
    () =>
      libraryIndex(
        smart?.progress ?? [],
        smart?.notes ?? [],
        smart?.entries ?? [],
        items,
      ),
    [smart, items],
  );
  const visible =
    needsRelated && !smart ? [] : filterLibrary(papers, filter, index);
  function edit(row: SavedPaper) {
    setEditing(row);
    setNote(row.note);
    setTags(row.tags.join(", "));
    setReading(row.status);
    setRemote(null);
  }
  async function save(expected: SavedPaper) {
    try {
      const updated = await savePaper(expected.metadata, expected, {
        note,
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        status: reading,
      });
      setPapers((rows) => rows.map((r) => (r.id === updated.id ? updated : r)));
      setEditing(null);
      setRemote(null);
    } catch (e) {
      const { data, error } = await database()
        .from("saved_papers")
        .select("*")
        .eq("id", expected.id)
        .single();
      if (!error && data.revision !== expected.revision) setRemote(data);
      throw e;
    }
  }
  return (
    <>
      <Heading
        eyebrow="COLLECT IDEAS, NOT TABS"
        title="Your personal library."
        action={
          <button
            onClick={() => {
              void load();
              if (smart || needsRelated) void loadSmart();
            }}
            disabled={action.busy}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        }
      >
        Papers worth returning to. Notes worth keeping. Private by default.
      </Heading>
      {action.status}
      <nav className="button-row research-tools" aria-label="Research tools">
        <Link href="/graph">Map my library</Link>
        <Link href="/compare">Compare saved papers</Link>
      </nav>
      <ReferenceManager onSaved={load} />
      <LibraryBackup refreshed={load} />
      <div className="two-column">
        <section>
          <div className="filters">
            <label>
              Search your library
              <input
                value={query}
                maxLength={120}
                onChange={(e) => changeFilter({ query: e.target.value })}
                placeholder="Title, note, or tag"
              />
            </label>
            <label>
              Reading status
              <select
                value={status}
                onChange={(e) =>
                  changeFilter({
                    status: e.target.value as LibraryFilter["status"],
                  })
                }
              >
                <option value="all">All papers</option>
                <option value="to_read">To read</option>
                <option value="reading">Reading</option>
                <option value="finished">Finished</option>
                <option value="archived">Archived</option>
              </select>
            </label>
            <label>
              Collection
              <select
                value={folder}
                onChange={(e) => changeFilter({ folder: e.target.value })}
              >
                <option value="">All collections</option>
                {collections.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Smart collection
              <select
                value={mode}
                onChange={(event) =>
                  changeFilter({
                    mode: event.target.value as LibraryFilter["mode"],
                  })
                }
              >
                {Object.entries(smartModes).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {mode === "project" && (
              <label>
                Project
                <select
                  value={project}
                  onChange={(event) =>
                    changeFilter({ project: event.target.value })
                  }
                >
                  <option value="">Choose a project</option>
                  {projects
                    .filter(({ id }) => index.projects.has(id))
                    .map(({ id, title }) => (
                      <option key={id} value={id}>
                        {title}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
          <details className="dashboard-controls">
            <summary>Saved library views</summary>
            <p className="muted">
              Filter presets are saved in this browser for your account.
            </p>
            <label>
              Open a saved view
              <select
                value={currentView}
                onChange={(event) => {
                  const view = views.find(
                    ({ id }) => id === event.target.value,
                  );
                  setCurrentView(view?.id ?? "");
                  if (view) setFilter(view.filter);
                }}
              >
                <option value="">Choose a view</option>
                {views.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <form
              className="button-row"
              onSubmit={(event) => {
                event.preventDefault();
                if (!viewName.trim() || views.length >= 20) return;
                const view = {
                  id: crypto.randomUUID(),
                  name: viewName.trim(),
                  filter,
                };
                if (storeViews([...views, view])) {
                  setViewName("");
                  setCurrentView(view.id);
                  setViewMessage("View saved.");
                }
              }}
            >
              <label>
                New view name
                <input
                  value={viewName}
                  onChange={(event) => setViewName(event.target.value)}
                  maxLength={60}
                />
              </label>
              <button disabled={!viewName.trim() || views.length >= 20}>
                Save current filters
              </button>
            </form>
            {currentView && (
              <button
                onClick={() => {
                  if (
                    storeViews(views.filter(({ id }) => id !== currentView))
                  ) {
                    setCurrentView("");
                    setViewMessage("View removed.");
                  }
                }}
              >
                Remove selected view
              </button>
            )}
            {viewMessage && <p role="status">{viewMessage}</p>}
          </details>
          {mode === "review" && (
            <p className="muted">
              Add the <strong>review</strong> tag to flag a paper for this view.
            </p>
          )}
          {needsRelated && smartError && (
            <p role="alert">
              Could not refresh smart collection data.{" "}
              <button onClick={() => void loadSmart()}>Retry</button>
            </p>
          )}
          {needsRelated && !smart && !smartError && (
            <p role="status">Loading smart collection…</p>
          )}
          <div className="button-row">
            <button
              disabled={!visible.length}
              onClick={() =>
                download(
                  "scholarium-library.bib",
                  visible
                    .map((paper) => citation(paper.metadata, "bibtex"))
                    .join("\n\n"),
                )
              }
            >
              Export BibTeX
            </button>
            <button
              disabled={!visible.length}
              onClick={() =>
                download(
                  "library.ris",
                  visible.map((p) => citation(p.metadata, "ris")).join("\n\n"),
                )
              }
            >
              <Download size={14} /> Export these references
            </button>
            {folder && (
              <button
                className="danger"
                disabled={action.busy}
                onClick={() => {
                  if (
                    confirm(
                      "Delete this collection? Saved papers remain in your library.",
                    )
                  )
                    void action.run(async () => {
                      const { error } = await database()
                        .from("collections")
                        .delete()
                        .eq("id", folder);
                      if (error) throw error;
                      setCollections((rows) =>
                        rows.filter((r) => r.id !== folder),
                      );
                      changeFilter({ folder: "" });
                    }, "Collection deleted.");
                }}
              >
                Delete collection
              </button>
            )}
          </div>
          {action.busy && !papers.length && (
            <p className="loading">Loading your library…</p>
          )}
          {!action.busy && (!needsRelated || smart) && !visible.length && (
            <Empty
              title={
                papers.length
                  ? "No papers match these filters."
                  : "Make space for a good paper."
              }
            >
              {papers.length ? (
                <button onClick={() => changeFilter(defaultLibraryFilter)}>
                  Clear filters
                </button>
              ) : (
                <>
                  <Link href="/search">Search the literature</Link> and save a
                  reference to start your library.
                </>
              )}
            </Empty>
          )}
          {visible.map((row) => (
            <div key={row.id}>
              <PaperCard paper={row.metadata} saved />
              <div className="paper-actions">
                <span className="pill">{row.status.replace("_", " ")}</span>
                {row.tags.map((t) => (
                  <span className="tag" key={t}>
                    {t}
                  </span>
                ))}
                <button onClick={() => edit(row)}>Edit notes & status</button>
                {folder && (
                  <button
                    disabled={action.busy}
                    onClick={() =>
                      void action.run(async () => {
                        const { error } = await database()
                          .from("collection_items")
                          .delete()
                          .eq("collection_id", folder)
                          .eq("saved_paper_id", row.id);
                        if (error) throw error;
                        setItems((items) =>
                          items.filter(
                            (i) =>
                              i.collection_id !== folder ||
                              i.saved_paper_id !== row.id,
                          ),
                        );
                      }, "Removed from this collection.")
                    }
                  >
                    Remove from collection
                  </button>
                )}
                <button
                  className="danger"
                  disabled={action.busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Remove this saved reference and its library note? Reader annotations remain until you delete them separately.",
                      )
                    )
                      void action.run(async () => {
                        const { error } = await database()
                          .from("saved_papers")
                          .delete()
                          .eq("id", row.id);
                        if (error) throw error;
                        setPapers((rows) =>
                          rows.filter((r) => r.id !== row.id),
                        );
                      }, "Reference removed.");
                  }}
                >
                  Remove from library
                </button>
              </div>
              {editing?.id === row.id && (
                <section className="panel">
                  <h3>Your private notes</h3>
                  <label>
                    Note
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={100000}
                    />
                  </label>
                  <label>
                    Tags, separated by commas
                    <input
                      value={tags}
                      onChange={(e) => setTags(e.target.value)}
                    />
                  </label>
                  <label>
                    Reading status
                    <select
                      value={reading}
                      onChange={(e) =>
                        setReading(e.target.value as SavedPaper["status"])
                      }
                    >
                      <option value="to_read">To read</option>
                      <option value="reading">Reading</option>
                      <option value="finished">Finished</option>
                      <option value="archived">Archived</option>
                    </select>
                  </label>
                  <div className="button-row">
                    <button
                      className="primary"
                      disabled={action.busy}
                      onClick={() =>
                        void action.run(() => save(editing), "Changes saved.")
                      }
                    >
                      Save changes
                    </button>
                    <button onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                  {remote && (
                    <div className="notice">
                      <h3>This paper changed on another device.</h3>
                      <p>Your edits are still above. Current server note:</p>
                      <blockquote>{remote.note || "No note"}</blockquote>
                      <p>
                        Server status: {remote.status}; tags:{" "}
                        {remote.tags.join(", ") || "none"}.
                      </p>
                      <button
                        disabled={action.busy}
                        onClick={() => {
                          if (
                            confirm(
                              "Replace the server version with the device edits shown above?",
                            )
                          )
                            void action.run(
                              () => save(remote),
                              "Conflict resolved.",
                            );
                        }}
                      >
                        Keep my edits
                      </button>
                      <button
                        onClick={() => {
                          if (
                            confirm(
                              "Discard your unsaved edits and use the server version?",
                            )
                          ) {
                            setPapers((rows) =>
                              rows.map((r) =>
                                r.id === remote.id ? remote : r,
                              ),
                            );
                            edit(remote);
                          }
                        }}
                      >
                        Use server version
                      </button>
                    </div>
                  )}
                </section>
              )}
            </div>
          ))}
        </section>
        <aside>
          <div className="side-note">
            <Folder size={22} />
            <h3>A place for every idea.</h3>
            <p>
              Build collections around a question, a project, or a reading list.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void action.run(async () => {
                  const { data, error } = await database()
                    .from("collections")
                    .insert({ name: name.trim() })
                    .select()
                    .single();
                  if (error) throw error;
                  setCollections((rows) => [...rows, data]);
                  setName("");
                }, "Collection created.");
              }}
            >
              <label>
                New collection
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={200}
                  required
                />
              </label>
              <button disabled={action.busy || !name.trim()}>
                <Plus size={14} /> Create collection
              </button>
            </form>
          </div>
          <div className="side-section">
            <h3>Your collections</h3>
            {collections.map((c) => (
              <button
                className="text-button"
                style={{ display: "flex" }}
                key={c.id}
                onClick={() => changeFilter({ folder: c.id })}
              >
                <Folder size={13} />
                {c.name}
              </button>
            ))}
          </div>
        </aside>
      </div>
    </>
  );
}
