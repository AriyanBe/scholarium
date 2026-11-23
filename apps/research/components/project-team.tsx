"use client";
import { accountUsername } from "../../../packages/shared-types/src/onboarding";

import Link from "next/link";
import { useEffect, useState } from "react";
import { paperSchema } from "../../../packages/shared-types/src/index";
import { database } from "../lib/client";
import { useUser } from "./session";
import { NotePreview } from "./reader-note";
import { readerLink, rememberPaper } from "./paper-card";
import { useAction } from "./common";

type Membership = {
  project_id: string;
  user_id: string;
  role: "viewer" | "editor";
  accepted_at: string | null;
};
type Item = {
  id: string;
  author_id: string | null;
  kind: "paper" | "note" | "highlight";
  title: string;
  body: string;
  paper_id: string | null;
  metadata: unknown;
  page: number | null;
  document_id: string | null;
  excerpt: string | null;
  revision: number;
  updated_at: string;
};
type Comment = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
};
const person = (id: string | null) =>
  id ? accountUsername(id) : "Former member";

export function ProjectInvitations({
  onChanged,
}: {
  onChanged(): Promise<void>;
}) {
  const owner = useUser().id;
  const [rows, setRows] = useState<
    { project_id: string; title: string; inviter: string; role: string }[]
  >([]);
  const action = useAction();
  async function load() {
    const { data, error } = await database().rpc("pending_project_invitations");
    if (error) throw error;
    setRows(data);
  }
  useEffect(() => {
    void action.run(load);
  }, [owner]);
  if (!rows.length) return action.status;
  return (
    <section className="form-section">
      <h2>Project invitations</h2>
      {action.status}
      {rows.map((invite) => (
        <div className="button-row" key={invite.project_id}>
          <p>
            {invite.title} · {invite.role} · Invited by {person(invite.inviter)}
          </p>
          {[true, false].map((accept) => (
            <button
              key={String(accept)}
              disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  const { error } = await database().rpc("respond_to_project", {
                    project: invite.project_id,
                    accept,
                  });
                  if (error) throw error;
                  await Promise.all([load(), onChanged()]);
                })
              }
            >
              {accept ? "Accept invitation" : "Decline"}
            </button>
          ))}
        </div>
      ))}
    </section>
  );
}

export function ProjectTeam({
  project,
  projectOwner,
  revision,
  onExit,
}: {
  project: string;
  projectOwner: string;
  revision: number;
  onExit(): void;
}) {
  const user = useUser().id;
  const owner = projectOwner === user;
  const [team, setTeam] = useState<Membership[]>([]);
  const [connections, setConnections] = useState<
    { id: string; name: string }[]
  >([]);
  const [items, setItems] = useState<Item[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const action = useAction();
  const role = owner
    ? "owner"
    : team.find((member) => member.user_id === user && member.accepted_at)
        ?.role;
  const write = role === "owner" || role === "editor";
  async function load(page: number) {
    const db = database();
    const [members, shared] = await Promise.all([
      db
        .from("project_members")
        .select("project_id,user_id,role,accepted_at")
        .eq("project_id", project)
        .limit(31),
      db
        .from("project_shared_items")
        .select(
          "id,author_id,kind,title,body,paper_id,metadata,page,document_id,excerpt,revision,updated_at",
        )
        .eq("project_id", project)
        .order("updated_at", { ascending: false })
        .order("id")
        .range(page * 20, page * 20 + 20),
    ]);
    if (members.error || shared.error) throw members.error ?? shared.error;
    if (
      !owner &&
      !members.data.some(
        (member) => member.user_id === user && member.accepted_at,
      )
    ) {
      onExit();
      return;
    }
    setTeam(members.data);
    const next = shared.data.slice(0, 20);
    const selected = /^#shared-item-([a-f0-9-]{36})$/i.exec(location.hash)?.[1];
    if (page === 0 && selected && !next.some(({ id }) => id === selected)) {
      const item = await db.from("project_shared_items")
        .select("id,author_id,kind,title,body,paper_id,metadata,page,document_id,excerpt,revision,updated_at")
        .eq("project_id", project).eq("id", selected).maybeSingle();
      if (item.error) throw item.error;
      if (item.data) next.unshift(item.data);
    }
    setItems(next);
    setMore(shared.data.length === 21);
    setPage(page);
  }
  useEffect(() => {
    void action.run(() => load(0));
  }, [project]);
  useEffect(() => {
    const hash = location.hash;
    if (hash.startsWith("#shared-item-")) document.getElementById(hash.slice(1))?.focus();
  }, [items]);
  async function getConnections() {
    const db = database();
    const { data, error } = await db
      .from("connections")
      .select("user_a,user_b")
      .order("id")
      .limit(100);
    if (error) throw error;
    const ids = data.map(({ user_a, user_b }) =>
      user_a === user ? user_b : user_a,
    );
    if (!ids.length) {
      setConnections([]);
      return;
    }
    const profiles = await db
      .from("profiles")
      .select("id,display_name")
      .in("id", ids);
    if (profiles.error) throw profiles.error;
    setConnections(
      ids.map((id) => ({
        id,
        name:
          profiles.data.find((profile) => profile.id === id)?.display_name ||
          person(id),
      })),
    );
  }
  async function manage(
    person: string,
    requested_role: "viewer" | "editor" | "remove",
  ) {
    const { error } = await database().rpc("manage_project_member", {
      project,
      person,
      requested_role,
    });
    if (error) throw error;
    await load(page);
  }
  return (
    <div className="project-team">
      <div className="button-row">
        <h3>Shared workspace{role ? ` · ${role}` : ""}</h3>
        <button
          disabled={action.busy}
          type="button"
          onClick={() => void action.run(() => load(page))}
        >
          Refresh shared items
        </button>
      </div>
      {action.status}
      {owner ? (
        <details
          className="form-section"
          onToggle={(event) => {
            if (event.currentTarget.open) void action.run(getConnections);
          }}
        >
          <summary>Manage collaborators</summary>
          <p className="muted">
            Invite accepted connections by role. Members can read the project
            title, description and shared items. Private entries and library
            records stay private.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              void action.run(
                () =>
                  manage(
                    String(fields.get("person")),
                    fields.get("role") === "editor" ? "editor" : "viewer",
                  ),
                "Invitation is available in Projects.",
              );
            }}
          >
            <label>
              Connection
              <select defaultValue="" name="person" required>
                <option value="">Choose a connection</option>
                {connections
                  .filter(
                    ({ id }) => !team.some(({ user_id }) => user_id === id),
                  )
                  .map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Access
              <select name="role">
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
              </select>
            </label>
            <button disabled={action.busy}>Invite</button>
          </form>
          {team.map((member) => (
            <div className="button-row" key={member.user_id}>
              <span>
                {connections.find(({ id }) => id === member.user_id)?.name ||
                  person(member.user_id)}{" "}
                · {member.accepted_at ? "Accepted" : "Pending"}
              </span>
              <label>
                Role
                <select
                  value={member.role}
                  disabled={action.busy}
                  onChange={(event) => {
                    const role =
                      event.target.value === "editor" ? "editor" : "viewer";
                    void action.run(() => manage(member.user_id, role));
                  }}
                >
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                </select>
              </label>
              <button
                disabled={action.busy}
                onClick={() => {
                  if (
                    confirm(
                      "Remove this collaborator and revoke project access?",
                    )
                  )
                    void action.run(() => manage(member.user_id, "remove"));
                }}
              >
                Revoke access
              </button>
              {team.length === 1 && member.accepted_at && (
                <button
                  disabled={action.busy}
                  onClick={() => {
                    if (
                      !confirm(
                        "Transfer ownership to this collaborator? This requires an empty private section. You will lose access.",
                      )
                    )
                      return;
                    void action.run(async () => {
                      const { error } = await database().rpc(
                        "transfer_research_project",
                        {
                          project,
                          recipient: member.user_id,
                          expected_revision: revision,
                        },
                      );
                      if (error) throw error;
                      onExit();
                    });
                  }}
                >
                  Transfer ownership
                </button>
              )}
            </div>
          ))}
        </details>
      ) : (
        role && (
          <button
            disabled={action.busy}
            onClick={() => {
              if (!confirm("Leave this project?")) return;
              void action.run(async () => {
                const { error } = await database().rpc("respond_to_project", {
                  project,
                  accept: false,
                });
                if (error) throw error;
                onExit();
              });
            }}
          >
            Leave project
          </button>
        )
      )}
      {write && (
        <form
          className="form-section"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const fields = new FormData(form);
            void action.run(async () => {
              const { error } = await database()
                .from("project_shared_items")
                .insert({
                  project_id: project,
                  kind: "note",
                  title: String(fields.get("title")).trim(),
                  body: String(fields.get("body")),
                });
              if (error) throw error;
              form.reset();
              await load(0);
            });
          }}
        >
          <h4>Add shared note</h4>
          <label>
            Title
            <input name="title" required maxLength={500} />
          </label>
          <label>
            Note
            <textarea name="body" required maxLength={6000} />
          </label>
          <button disabled={action.busy}>Post to project</button>
        </form>
      )}
      {!items.length && (
        <p className="muted">
          Shared papers, notes and highlights will appear here. Share saved
          papers and selected highlights from the reader.
        </p>
      )}
      {items.map((item) => {
        const paper = paperSchema.safeParse(item.metadata);
        return (
          <article className="annotation" key={item.id} id={"shared-item-" + item.id} tabIndex={-1}>
            <p className="eyebrow">
              {item.kind} ·{" "}
              {item.author_id === user ? "You" : person(item.author_id)} ·{" "}
              {new Date(item.updated_at).toLocaleDateString()}
            </p>
            <h4>
              {paper.success ? (
                <Link
                  href={readerLink(paper.data)}
                  onClick={() => rememberPaper(paper.data)}
                >
                  {paper.data.title}
                </Link>
              ) : (
                item.title
              )}
            </h4>
            {item.excerpt && (
              <>
                <blockquote>{item.excerpt}</blockquote>
                {item.paper_id && (
                  <Link
                    href={
                      "/reader?" + new URLSearchParams({ ref: item.paper_id })
                    }
                  >
                    Open paper
                  </Link>
                )}
                <p className="muted">
                  {item.document_id === "abstract"
                    ? "Abstract"
                    : item.document_id?.startsWith("PMC")
                      ? "Structured article"
                      : `Document page ${(item.page ?? 0) + 1}`}
                </p>
              </>
            )}
            {item.body && <NotePreview source={item.body} />}
            {item.kind === "note" && write && (
              <button
                onClick={() => setEditing(editing === item.id ? null : item.id)}
              >
                Edit note
              </button>
            )}
            {editing === item.id && write && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const fields = new FormData(event.currentTarget);
                  void action.run(async () => {
                    const { data, error } = await database()
                      .from("project_shared_items")
                      .update({
                        title: String(fields.get("title")).trim(),
                        body: String(fields.get("body")),
                      })
                      .eq("id", item.id)
                      .eq("revision", item.revision)
                      .select("id")
                      .maybeSingle();
                    if (error) throw error;
                    if (!data)
                      throw Error(
                        "This note changed or your access was revoked. Refresh before retrying.",
                      );
                    setEditing(null);
                    await load(page);
                  });
                }}
              >
                <label>
                  Title
                  <input
                    name="title"
                    required
                    maxLength={500}
                    defaultValue={item.title}
                  />
                </label>
                <label>
                  Note
                  <textarea
                    name="body"
                    maxLength={6000}
                    defaultValue={item.body}
                  />
                </label>
                <button disabled={action.busy}>Save shared note</button>
              </form>
            )}
            {item.kind === "highlight" && (
              <ProjectComments
                project={project}
                itemId={item.id}
                write={write}
                owner={owner}
              />
            )}
            {(owner || item.author_id === user) && (
              <button
                disabled={action.busy}
                onClick={() => {
                  if (!confirm("Remove this shared item for all members?"))
                    return;
                  void action.run(async () => {
                    const { data, error } = await database()
                      .from("project_shared_items")
                      .delete()
                      .eq("id", item.id)
                      .eq("revision", item.revision)
                      .select("id")
                      .maybeSingle();
                    if (error) throw error;
                    if (!data)
                      throw Error(
                        "This item changed or your access was revoked. Refresh before retrying.",
                      );
                    await load(0);
                  });
                }}
              >
                {item.kind === "highlight"
                  ? "Revoke highlight"
                  : "Remove shared item"}
              </button>
            )}
          </article>
        );
      })}
      {(page > 0 || more) && (
        <nav className="button-row" aria-label="Shared item pages">
          <button
            disabled={action.busy || !page}
            onClick={() => void action.run(() => load(page - 1))}
          >
            Newer shared items
          </button>
          <button
            disabled={action.busy || !more}
            onClick={() => void action.run(() => load(page + 1))}
          >
            Older shared items
          </button>
        </nav>
      )}
    </div>
  );
}

function ProjectComments({
  project,
  itemId,
  owner,
  write,
}: {
  project: string;
  itemId: string;
  owner: boolean;
  write: boolean;
}) {
  const viewer = useUser().id;
  const [comments, setComments] = useState<Comment[]>([]);
  const action = useAction();
  async function load() {
    const { data, error } = await database()
      .from("project_highlight_comments")
      .select("id,author_id,body,created_at")
      .eq("project_id", project)
      .eq("item_id", itemId)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(50);
    if (error) throw error;
    setComments(data);
  }
  return (
    <details
      onToggle={(event) => {
        if (event.currentTarget.open) void action.run(load);
      }}
    >
      <summary>Recent comments</summary>
      {action.status}
      {comments.map((comment) => (
        <div className="annotation" key={comment.id}>
          <p className="eyebrow">
            {comment.author_id === viewer ? "You" : person(comment.author_id)} ·{" "}
            {new Date(comment.created_at).toLocaleDateString()}
          </p>
          <p>{comment.body}</p>
          {(owner || comment.author_id === viewer) && (
            <button
              type="button"
              disabled={action.busy}
              onClick={() => {
                if (!confirm("Remove this comment?")) return;
                void action.run(async () => {
                  const { error } = await database()
                    .from("project_highlight_comments")
                    .delete()
                    .eq("id", comment.id);
                  if (error) throw error;
                  await load();
                });
              }}
            >
              Remove comment
            </button>
          )}
        </div>
      ))}
      {write && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const body = String(new FormData(form).get("body")).trim();
            if (!body) return;
            void action.run(async () => {
              const { error } = await database()
                .from("project_highlight_comments")
                .insert({ project_id: project, item_id: itemId, body });
              if (error) throw error;
              form.reset();
              await load();
            });
          }}
        >
          <label>
            Comment
            <textarea name="body" required maxLength={2000} />
          </label>
          <button disabled={action.busy}>Post comment</button>
        </form>
      )}
    </details>
  );
}
