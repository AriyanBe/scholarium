"use client";
import { accountUsername } from "../../../packages/shared-types/src/onboarding";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Portrait } from "./portrait";
import { allRows, api, database } from "../lib/client";
import { useUser } from "./session";
import { Heading, Empty, useAction } from "./common";
import {
  paperSchema,
  type Paper,
} from "../../../packages/shared-types/src/index";
import { safeExternalURL } from "../../../packages/shared-types/src/web";
import { readerLink, rememberPaper } from "./paper-card";
type Profile = {
  id: string;
  display_name: string;
  username?:string|null;
  bio: string;
  institution: string | null;
  orcid: string | null;
  position: string | null;
  website: string | null;
};
function AcademicProfile({profile}: {profile: Profile}) {
  const [identity,setIdentity] = useState<{avatar:string|null;orcid:string|null}|null>(null);
  const action = useAction();
  const username = profile.username || accountUsername(profile.id);
  const name = profile.display_name || username;
  return <>
    <div className="portrait-summary"><Portrait value={identity?.avatar} name={name} size={48}/>
      <div><h3>{name}</h3><p className="profile-handle">@{username}</p></div>
    </div>
    <p>{profile.bio}</p>
    <p className="muted">{[profile.position === "Prefer not to disclose" ? null : profile.position, profile.institution].filter(Boolean).join(" · ")}</p>
    {identity?.orcid ? <p><span className="orcid-indicator">✓</span> Verified ORCID <a href={"https://orcid.org/"+identity.orcid}>{identity.orcid}</a></p>
      : profile.orcid && <p>Self-reported ORCID {profile.orcid}</p>}
    {!identity && <button disabled={action.busy} onClick={() => void action.run(async()=>{
      setIdentity(await api("/v1/profile-identity?id="+encodeURIComponent(profile.id)));
    })}>{action.busy ? "Loading identity…" : "View profile identity"}</button>}
    {action.status}
  </>;
}
type Connection = { id: string; user_a: string; user_b: string };
type Request = { id: string; sender: string; recipient: string };
type Message = {
  id: string;
  sender: string;
  body: string;
  paper_id: string | null;
  paper_snapshot: unknown;
  created_at: string;
};
export function Connections() {
  const user = useUser(),
    params = useSearchParams(),
    action = useAction();
  const [people, setPeople] = useState<Profile[]>([]),
    [requests, setRequests] = useState<Request[]>([]),
    [connections, setConnections] = useState<Connection[]>([]),
    [known, setKnown] = useState<Profile[]>([]),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState<Connection | null>(null),
    [messages, setMessages] = useState<Message[]>([]),
    [body, setBody] = useState(""),
    [share, setShare] = useState<Paper | null>(null),
    [report, setReport] = useState(""),
    [count, setCount] = useState(50);
  const shareRef = params.get("share");
  function other(c: Connection) {
    return c.user_a === user.id ? c.user_b : c.user_a;
  }
  function name(id: string) {
    return (
      known.find((p) => p.id === id)?.display_name || known.find(p=>p.id===id)?.username ||
      accountUsername(id)
    );
  }
  async function load() {
    await action.run(async () => {
      const [r, c] = await Promise.all([
        allRows<Request>("connection_requests"),
        allRows<Connection>("connections"),
      ]);
      setRequests(r);
      setConnections(c);
      const ids = [
        ...new Set([
          ...r.flatMap((x) => [x.sender, x.recipient]),
          ...c.flatMap((x) => [x.user_a, x.user_b]),
        ]),
      ];
      if (ids.length) {
        const { data, error } = await database()
          .from("profiles")
          .select("*")
          .in("id", ids);
        if (error) throw error;
        setKnown(data ?? []);
      }
    });
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (!shareRef) return;
    void action.run(async () => {
      const cached = sessionStorage.getItem("paper:" + shareRef);
      if (cached) {
        setShare(paperSchema.parse(JSON.parse(cached)));
        return;
      }
      const { data, error } = await database()
        .from("saved_papers")
        .select("metadata")
        .eq("paper_id", shareRef)
        .maybeSingle();
      if (error) throw error;
      if (data) setShare(paperSchema.parse(data.metadata));
      else throw Error("Reopen the paper in the reader before sharing.");
    });
  }, [shareRef]);
  async function loadMessages(connection: Connection, limit = count) {
    const { data: conversation, error } = await database()
      .from("conversations")
      .select("id")
      .eq("connection_id", connection.id)
      .maybeSingle();
    if (error) throw error;
    if (!conversation) {
      setMessages([]);
      throw Error(
        "This conversation is unavailable, possibly because one person blocked the connection.",
      );
    }
    const rows = await database()
      .from("messages")
      .select("*")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);
    if (rows.error) throw rows.error;
    setMessages((rows.data ?? []).reverse());
  }
  return (
    <>
      <Heading
        eyebrow="GOOD RESEARCH STARTS CONVERSATIONS"
        title="A quieter kind of connection."
      >
        Private, accepted connections. Thoughtful notes. Papers shared as
        references, never as someone else’s licensed PDF.
      </Heading>
      {action.status}
      {share && (
        <div className="notice">
          Ready to share: <strong>{share.title}</strong>
          <p>Choose an accepted connection, then send your recommendation.</p>
          <button onClick={() => setShare(null)}>Remove attached paper</button>
        </div>
      )}
      <div className="two-column">
        <section>
          {selected ? (
            <>
              <div className="page-heading">
                <h2>{name(other(selected))}</h2>
                <div className="button-row">
                  <button
                    disabled={action.busy}
                    onClick={() =>
                      void action.run(() => loadMessages(selected))
                    }
                  >
                    Refresh messages
                  </button>
                  <button onClick={() => setSelected(null)}>
                    Back to connections
                  </button>
                </div>
              </div>
              <div className="messages" aria-label="Private messages">
                {messages.map((m) => {
                  const parsed = paperSchema.safeParse(m.paper_snapshot);
                  return (
                    <article
                      className={
                        "message " + (m.sender === user.id ? "own" : "")
                      }
                      key={m.id}
                    >
                      <small>
                        {m.sender === user.id ? "You" : name(m.sender)} ·{" "}
                        {new Date(m.created_at).toLocaleString()}
                      </small>
                      <p>{m.body}</p>
                      {parsed.success ? (
                        <>
                          <Link
                            href={readerLink(parsed.data)}
                            onClick={() => rememberPaper(parsed.data)}
                          >
                            {parsed.data.title}
                          </Link>
                          <p>
                            <small>
                              Shared reference · verify the original source
                            </small>
                          </p>
                        </>
                      ) : m.paper_id && safeExternalURL(m.paper_id) ? (
                        <a href={m.paper_id} target="_blank" rel="noreferrer">
                          Open shared source
                        </a>
                      ) : null}
                    </article>
                  );
                })}
              </div>
              {messages.length >= count && (
                <button
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      await loadMessages(selected, count + 50);
                      setCount((c) => c + 50);
                    })
                  }
                >
                  Load older messages
                </button>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void action.run(async () => {
                    const { error } = await database().rpc(
                      "send_research_message",
                      {
                        recipient: other(selected),
                        body: body.trim(),
                        paper: share,
                      },
                    );
                    if (error) throw error;
                    setBody("");
                    setShare(null);
                    await loadMessages(selected);
                  }, "Message sent.");
                }}
              >
                <label>
                  Research note
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    maxLength={4000}
                    placeholder="A paper, a question, a thoughtful recommendation…"
                  />
                </label>
                <button
                  className="primary"
                  disabled={action.busy || (!body.trim() && !share)}
                >
                  Send {share ? "paper & note" : "message"}
                </button>
              </form>
              <section className="form-section">
                <h3>Safety & privacy</h3>
                <div className="button-row">
                  <button
                    disabled={action.busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Block this researcher? New sharing and incoming conversation access will stop.",
                        )
                      )
                        void action.run(async () => {
                          const { error } = await database()
                            .from("blocks")
                            .upsert(
                              { blocked_id: other(selected) },
                              { onConflict: "user_id,blocked_id" },
                            );
                          if (error) throw error;
                          setSelected(null);
                          setMessages([]);
                        }, "Account blocked. Manage blocks in Settings.");
                    }}
                  >
                    Block account
                  </button>
                  <button
                    className="danger"
                    disabled={action.busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Remove this connection and its conversation? This cannot be undone.",
                        )
                      )
                        void action.run(async () => {
                          const { error } = await database()
                            .from("connections")
                            .delete()
                            .eq("id", selected.id);
                          if (error) throw error;
                          setConnections((rows) =>
                            rows.filter((c) => c.id !== selected.id),
                          );
                          setSelected(null);
                        }, "Connection removed.");
                    }}
                  >
                    Remove connection
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void action.run(async () => {
                      const { error } = await database()
                        .from("reports")
                        .insert({
                          reported_id: other(selected),
                          reason: report,
                        });
                      if (error) throw error;
                      setReport("");
                    }, "Report recorded for the deployment operator.");
                  }}
                >
                  <label>
                    Report a concern
                    <textarea
                      value={report}
                      onChange={(e) => setReport(e.target.value)}
                      minLength={1}
                      maxLength={2000}
                      required
                    />
                  </label>
                  <button disabled={action.busy}>Submit report</button>
                </form>
              </section>
            </>
          ) : (
            <>
              <h2>Your connections</h2>
              {connections.map((c) => (
                <article className="paper-row" key={c.id}>
                  <h3>{name(other(c))}</h3>
                  <p className="muted">
                    {known.find((p) => p.id === other(c))?.institution ??
                      "Private research connection"}
                  </p>
                  <button
                    onClick={() =>
                      void action.run(async () => {
                        setSelected(c);
                        setCount(50);
                        await loadMessages(c, 50);
                      })
                    }
                  >
                    {share ? "Share this paper" : "Open conversation"}
                  </button>
                </article>
              ))}
              {!connections.length && (
                <Empty title="Start with one good conversation.">
                  Find a discoverable researcher below. Sharing is available
                  after they accept your request.
                </Empty>
              )}
              <section className="form-section">
                <h2>Find researchers</h2>
                <form
                  className="search-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void action.run(async () => {
                      const clean = query.trim().replace(/[%_*(),]/g, "");
                      if (clean.length < 2)
                        throw Error("Enter at least two letters or digits.");
                      const filter = ["display_name", "institution", "orcid"]
                        .map((field) => `${field}.ilike.%${clean}%`)
                        .join(",");
                      const { data, error } = await database()
                        .from("profiles")
                        .select("*")
                        .or(filter)
                        .neq("id", user.id)
                        .limit(30);
                      if (error) throw error;
                      setPeople(data ?? []);
                    });
                  }}
                >
                  <input
                    aria-label="Find researchers by name, institution or ORCID"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    minLength={2}
                    placeholder="Name, institution, or ORCID"
                    required
                  />
                  <button disabled={action.busy}>Search</button>
                </form>
                {people.map((p) => (
                  <article key={p.id} className="paper-row">
                    <AcademicProfile profile={p}/>
                    {safeExternalURL(p.website) && (
                      <a
                        className="inline-link"
                        href={p.website!}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Personal website
                      </a>
                    )}
                    <button
                      disabled={
                        action.busy ||
                        connections.some((c) => other(c) === p.id) ||
                        requests.some(
                          (r) => r.sender === user.id && r.recipient === p.id,
                        )
                      }
                      onClick={() =>
                        void action.run(async () => {
                          const { data, error } = await database()
                            .from("connection_requests")
                            .insert({ sender: user.id, recipient: p.id })
                            .select()
                            .single();
                          if (error) throw error;
                          setRequests((rows) => [...rows, data]);
                        }, "Connection request sent.")
                      }
                    >
                      Request connection
                    </button>
                  </article>
                ))}
              </section>
            </>
          )}
        </section>
        <aside>
          <div className="side-note">
            <h3>
              By invitation.
              <br />
              By intention.
            </h3>
            <p>
              No public timelines, follower counts, or popularity scores. Choose
              what to share and with whom.
            </p>
            <Link className="inline-link" href="/settings">
              Manage profile visibility
            </Link>
          </div>
          <div className="side-section">
            <h3>Incoming requests</h3>
            {requests
              .filter((r) => r.recipient === user.id)
              .map((r) => (
                <div className="annotation" key={r.id}>
                  <p>{name(r.sender)}</p>
                  <div className="button-row">
                    <button
                      disabled={action.busy}
                      onClick={() =>
                        void action.run(async () => {
                          const { error } = await database().rpc(
                            "accept_connection",
                            { request_id: r.id },
                          );
                          if (error) throw error;
                          setRequests((rows) =>
                            rows.filter((x) => x.id !== r.id),
                          );
                          const c = await allRows<Connection>("connections");
                          setConnections(c);
                        }, "Connection accepted.")
                      }
                    >
                      Accept
                    </button>
                    <button
                      disabled={action.busy}
                      onClick={() =>
                        void action.run(async () => {
                          const { error } = await database()
                            .from("connection_requests")
                            .delete()
                            .eq("id", r.id);
                          if (error) throw error;
                          setRequests((rows) =>
                            rows.filter((x) => x.id !== r.id),
                          );
                        })
                      }
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            {!requests.some((r) => r.recipient === user.id) && (
              <p>No pending requests.</p>
            )}
          </div>
          <div className="side-section">
            <h3>Sent requests</h3>
            {requests
              .filter((r) => r.sender === user.id)
              .map((r) => (
                <div className="annotation" key={r.id}>
                  <p>{name(r.recipient)}</p>
                  <button
                    disabled={action.busy}
                    onClick={() =>
                      void action.run(async () => {
                        const { error } = await database()
                          .from("connection_requests")
                          .delete()
                          .eq("id", r.id);
                        if (error) throw error;
                        setRequests((rows) =>
                          rows.filter((x) => x.id !== r.id),
                        );
                      })
                    }
                  >
                    Cancel request
                  </button>
                </div>
              ))}
          </div>
          <button disabled={action.busy} onClick={() => void load()}>
            Refresh connections
          </button>
        </aside>
      </div>
    </>
  );
}
