"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Folder, Download } from "lucide-react";
import type {
  SavedPaper,
  Collection,
} from "../../../../../packages/shared-types/src/web";
import { citation } from "../../../../../packages/shared-types/src/index";
import { allRows, database, download, savePaper } from "../../../lib/client";
import { Heading, Empty, useAction } from "../../../components/common";
import { PaperCard } from "../../../components/paper-card";
export default function Page() {
  const [papers, setPapers] = useState<SavedPaper[]>([]),
    [collections, setCollections] = useState<Collection[]>([]),
    [items, setItems] = useState<
      { id: string; collection_id: string; saved_paper_id: string }[]
    >([]),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [folder, setFolder] = useState(""),
    [name, setName] = useState(""),
    [editing, setEditing] = useState<SavedPaper | null>(null),
    [note, setNote] = useState(""),
    [tags, setTags] = useState(""),
    [reading, setReading] = useState<SavedPaper["status"]>("to_read"),
    [remote, setRemote] = useState<SavedPaper | null>(null);
  const action = useAction();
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
  useEffect(() => {
    void load();
  }, []);
  const visible = papers.filter(
    (p) =>
      (status === "all" || p.status === status) &&
      (!folder ||
        items.some(
          (i) => i.collection_id === folder && i.saved_paper_id === p.id,
        )) &&
      (!query ||
        `${p.metadata.title} ${p.note} ${p.tags.join(" ")}`
          .toLowerCase()
          .includes(query.toLowerCase())),
  );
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
          <button onClick={() => void load()} disabled={action.busy}>
            <RefreshCw size={14} /> Refresh
          </button>
        }
      >
        Papers worth returning to. Notes worth keeping. Private by default.
      </Heading>
      {action.status}
      <div className="two-column">
        <section>
          <div className="filters">
            <label>
              Search your library
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Title, note, or tag"
              />
            </label>
            <label>
              Reading status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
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
                onChange={(e) => setFolder(e.target.value)}
              >
                <option value="">All collections</option>
                {collections.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="button-row">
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
                      setFolder("");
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
          {!action.busy && !visible.length && (
            <Empty title="Make space for a good paper.">
              <Link href="/search">Search the literature</Link> and save a
              reference to start your library.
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
                onClick={() => setFolder(c.id)}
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
