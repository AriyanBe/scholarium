"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Plus,
  RefreshCw,
  Folder,
  MoreHorizontal,
  SlidersHorizontal,
  LayoutGrid,
  List,
  Pencil,
  Quote,
  BookOpen,
  ArrowDownUp,
} from "lucide-react";
import type {
  SavedPaper,
  Collection,
} from "../../../../../../packages/shared-types/src/web";
import { citation } from "../../../../../../packages/shared-types/src/index";
import {
  api,
  allRows,
  database,
  download,
  savePaper,
} from "../../../../lib/client";
import { Heading, Empty, useAction } from "../../../../components/common";
import { PaperCard } from "../../../../components/paper-card";
import { readerLink, rememberPaper } from "../../../../components/paper-card";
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
  const [tab, setTab] = useState("All papers");
  const [tool, setTool] = useState<"identifier" | "manual" | "bibtex" | null>(
    null,
  );
  const filterDialog = useRef<HTMLDialogElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sort, setSort] = useState("published");
  const [layout, setLayout] = useState("list");
  const [selected, setSelected] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<LibraryFilter>(defaultLibraryFilter);
  const tag = filter.tag ?? "";
  const setTag = (tag: string) => changeFilter({ tag: tag || undefined });
  function prefer(key: "sort" | "layout", value: string) {
    (key === "sort" ? setSort : setLayout)(value);
    try {
      localStorage.setItem(viewKey + ":" + key, value);
    } catch {}
  }
  useEffect(() => {
    try {
      setSort(
        localStorage.getItem(viewKey + ":sort") === "title"
          ? "title"
          : "published",
      );
      setLayout(
        localStorage.getItem(viewKey + ":layout") === "grid" ? "grid" : "list",
      );
    } catch {}
  }, [viewKey]);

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
      setLoaded(true);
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
    needsRelated && !smart
      ? []
      : filterLibrary(papers, filter, index)
          .filter(
            (p) =>
              tab !== "Reading list" ||
              ["reading", "to_read"].includes(p.status),
          )
          .sort((a, b) =>
            sort === "title"
              ? a.metadata.title.localeCompare(b.metadata.title)
              : (b.metadata.published ?? "").localeCompare(
                  a.metadata.published ?? "",
                ) || a.metadata.title.localeCompare(b.metadata.title),
          );
  const selection = visible.filter((row) => selected.includes(row.id));
  function exportRows(rows: SavedPaper[], format: "bibtex" | "ris") {
    download(
      "scholarium-library." + (format === "bibtex" ? "bib" : "ris"),
      rows.map((row) => citation(row.metadata, format)).join("\n\n"),
    );
  }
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
        eyebrow="YOUR PERSONAL COLLECTION"
        title="Your library."
        action={
          <div className="lib-actions">
            <button
              className="primary"
              onClick={() =>
                setTool(tool === "identifier" ? null : "identifier")
              }
            >
              <Plus size={15} /> Add paper
            </button>
            <details className="library-menu">
              <summary aria-label="Library actions" title="Library actions">
                <MoreHorizontal size={18} />
              </summary>
              <div
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest("button,a"))
                    e.currentTarget.parentElement?.removeAttribute("open");
                }}
              >
                <Link href="/graph">Map my library</Link>
                <Link href="/compare">Compare saved papers</Link>
                <button onClick={() => setTool("manual")}>
                  Manage references
                </button>
                <button onClick={() => setTool("bibtex")}>
                  Import references
                </button>
                <details>
                  <summary>Export references</summary>
                  {(["bibtex", "ris"] as const).map((f) => (
                    <button
                      key={f}
                      disabled={!visible.length}
                      onClick={() => exportRows(visible, f)}
                    >
                      {f === "bibtex" ? "BibTeX" : "RIS"}
                    </button>
                  ))}
                  {(["apa", "vancouver"] as const).map((style) => (
                    <button
                      key={style}
                      disabled={!visible.length || action.busy}
                      onClick={() =>
                        void action.run(async () => {
                          if (visible.length > 100)
                            throw Error(
                              "Filter your library to 100 or fewer papers for a formatted bibliography.",
                            );
                          const papers = visible.map(
                            ({
                              metadata: {
                                id,
                                title,
                                authors,
                                published,
                                doi,
                                pmid,
                                journal,
                                kind,
                              },
                            }) => ({
                              id,
                              title,
                              authors,
                              published,
                              doi,
                              pmid,
                              journal,
                              kind,
                            }),
                          );
                          const { text } = await api<{ text: string }>(
                            "/v1/bibliography",
                            {
                              method: "POST",
                              body: JSON.stringify({ style, papers }),
                            },
                          );
                          download(
                            "scholarium-" + style + ".txt",
                            text,
                            "text/plain",
                          );
                        })
                      }
                    >
                      {style === "apa" ? "APA" : "Vancouver"}
                    </button>
                  ))}
                </details>
                <Link href="/settings#data-privacy">Data &amp; Privacy</Link>
                <button
                  disabled={action.busy}
                  onClick={() => {
                    void load();
                    if (smart || needsRelated) void loadSmart();
                  }}
                >
                  <RefreshCw size={14} /> Refresh
                </button>
              </div>
            </details>
          </div>
        }
      >
        A collection of ideas worth returning to.
      </Heading>
      {action.status}
      {tool && (
        <section>
          <button onClick={() => setTool(null)}>Close reference tools</button>
          <ReferenceManager key={tool} initialMethod={tool} onSaved={load} />
        </section>
      )}
      <nav className="tabs" aria-label="Library sections">
        {["All papers", "Collections", "Reading list", "Saved views"].map(
          (t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t);
                setSelected([]);
              }}
            >
              {t}
            </button>
          ),
        )}
      </nav>
      <div className="library-content">
        <section>
          {tab === "Collections" && (
            <aside>
              <div className="side-note">
                <Folder size={22} />
                <h3>A place for every idea.</h3>
                <p>
                  Build collections around a question, a project, or a reading
                  list.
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
          )}
          <div className="lib-toolbar">
            <input
              aria-label="Search library"
              type="search"
              value={query}
              maxLength={120}
              onChange={(e) => changeFilter({ query: e.target.value })}
              placeholder="Search your library"
            />
            <button
              aria-expanded={filtersOpen}
              aria-controls="library-filters"
              onClick={() => {
                filterDialog.current?.showModal();
                setFiltersOpen(true);
              }}
            >
              <SlidersHorizontal size={15} /> Filters
            </button>
            <button
              title={
                "Sort by " +
                (sort === "published" ? "title" : "publication date")
              }
              onClick={() =>
                prefer("sort", sort === "published" ? "title" : "published")
              }
            >
              <ArrowDownUp size={15} />
              {sort === "published" ? "Newest" : "Title"}
            </button>
            <button
              aria-label={
                layout === "list"
                  ? "Switch to grid view"
                  : "Switch to list view"
              }
              onClick={() =>
                prefer("layout", layout === "list" ? "grid" : "list")
              }
            >
              {layout === "list" ? (
                <LayoutGrid size={16} />
              ) : (
                <List size={16} />
              )}
            </button>
          </div>
          <dialog
            ref={filterDialog}
            onClose={() => setFiltersOpen(false)}
            id="library-filters"
            aria-label="Library filters"
            className="lib-filter-panel"
          >
            <label>
              Tag
              <select value={tag} onChange={(e) => setTag(e.target.value)}>
                <option value="">All tags</option>
                {[...new Set(papers.flatMap((p) => p.tags))].sort().map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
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
            <button onClick={() => filterDialog.current?.close()}>
              Show publications
            </button>
          </dialog>
          <div className="lib-chips">
            {Object.entries(filter)
              .filter(
                ([k, v]) =>
                  k !== "tag" &&
                  v !== defaultLibraryFilter[k as keyof LibraryFilter],
              )
              .map(([k, v]) => (
                <button
                  key={k}
                  onClick={() =>
                    changeFilter({
                      [k]: defaultLibraryFilter[k as keyof LibraryFilter],
                    })
                  }
                >
                  {k === "folder"
                    ? collections.find((c) => c.id === v)?.name
                    : k === "project"
                      ? projects.find((p) => p.id === v)?.title
                      : k === "mode"
                        ? smartModes[v as keyof typeof smartModes]
                        : v}{" "}
                  ×
                </button>
              ))}
            {tag && <button onClick={() => setTag("")}>{tag} ×</button>}
          </div>
          {tab === "Saved views" && (
            <section className="dashboard-controls">
              <h2>Saved views</h2>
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
            </section>
          )}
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
          {!loaded && !action.message && (
            <p className="loading">Loading your library…</p>
          )}
          {loaded &&
            !action.busy &&
            (!needsRelated || smart) &&
            !visible.length && (
              <Empty
                title={
                  papers.length
                    ? "No papers match these filters."
                    : "Make space for a good paper."
                }
              >
                {papers.length ? (
                  <button
                    onClick={() => {
                      changeFilter(defaultLibraryFilter);
                      setTag("");
                      setTab("All papers");
                    }}
                  >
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
          {loaded && (
            <p className="muted">
              {visible.length}{" "}
              {visible.length === 1 ? "publication" : "publications"}
            </p>
          )}
          {!!selection.length && (
            <div className="lib-toolbar" aria-label="Selected publications">
              <strong>{selection.length} selected</strong>
              {selection.length >= 2 && selection.length <= 10 && (
                <Link
                  href={
                    "/compare?" +
                    new URLSearchParams(
                      selection.map((p) => ["ref", p.paper_id]),
                    ).toString()
                  }
                >
                  Compare selected
                </Link>
              )}
              <button onClick={() => exportRows(selection, "bibtex")}>
                Export BibTeX
              </button>
              <button onClick={() => exportRows(selection, "ris")}>
                Export RIS
              </button>
              <button onClick={() => setSelected([])}>Clear selection</button>
            </div>
          )}
          <div className={"lib-results lib-" + layout}>
            {visible.map((row) => (
              <div key={row.id} className="lib-record">
                <input
                  className="lib-select"
                  type="checkbox"
                  aria-label={"Select " + row.metadata.title}
                  checked={selected.includes(row.id)}
                  onChange={(e) =>
                    setSelected((ids) =>
                      e.target.checked
                        ? [...ids, row.id]
                        : ids.filter((id) => id !== row.id),
                    )
                  }
                />
                <PaperCard paper={row.metadata} saved compact />
                <div className="paper-actions">
                  <span className="pill">{row.status.replace("_", " ")}</span>
                  {row.tags.map((t) => (
                    <span className="tag" key={t}>
                      {t}
                    </span>
                  ))}
                  <Link
                    aria-label="Read publication"
                    title="Read publication"
                    href={readerLink(row.metadata)}
                    onClick={() => rememberPaper(row.metadata)}
                  >
                    <BookOpen size={16} />
                  </Link>
                  <button
                    aria-label="Download citation"
                    title="Download citation"
                    onClick={() => exportRows([row], "bibtex")}
                  >
                    <Quote size={16} />
                  </button>
                  <button
                    aria-label="Edit notes and status"
                    title="Edit notes and status"
                    onClick={() => edit(row)}
                  >
                    <Pencil size={16} />
                  </button>
                  <details>
                    <summary aria-label="Collection and publication options">
                      <MoreHorizontal size={16} />
                    </summary>
                    <label>
                      Add to collection
                      <select
                        value=""
                        onChange={(e) => {
                          const collection_id = e.target.value;
                          if (collection_id)
                            void action.run(async () => {
                              const { data, error } = await database()
                                .from("collection_items")
                                .insert({
                                  collection_id,
                                  saved_paper_id: row.id,
                                })
                                .select()
                                .single();
                              if (error) throw error;
                              setItems((v) => [...v, data]);
                            }, "Added to collection.");
                        }}
                      >
                        <option value="">Choose collection</option>
                        {collections
                          .filter(
                            (c) =>
                              !items.some(
                                (i) =>
                                  i.collection_id === c.id &&
                                  i.saved_paper_id === row.id,
                              ),
                          )
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                    </label>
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
                  </details>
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
          </div>
        </section>
      </div>
    </>
  );
}
