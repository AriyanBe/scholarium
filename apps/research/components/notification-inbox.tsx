"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { paperSchema } from "../../../packages/shared-types/src/index";
import { alertQuery } from "../../../packages/shared-types/src/alerts";
import {
  canonicalPaperId,
  safeExternalURL,
} from "../../../packages/shared-types/src/web";
import { database } from "../lib/client";
import { readerLink, rememberPaper } from "./paper-card";
import { useUser } from "./session";
import { useAction } from "./common";

type Notice = {
  id: string;
  kind: string;
  payload: {
    paper?: unknown;
    reason?: string;
    type?: string;
    source?: string;
    noticeURL?: string;
    targetDOI?: string;
    detectedAt?: string;
  };
  read_at: string | null;
  created_at: string;
};
const noticeKinds = ["new_paper", "publication_alert"];
type Subscription = { id: string; name: string; query: unknown };
export const unreadChanged = "researcher:notifications-changed";
export function useUnread(owner: string) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void (async () => {
        const result = await database()
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", owner)
          .in("kind", noticeKinds)
          .is("read_at", null);
        if (active && !result.error) setCount(result.count ?? 0);
      })().catch(() => {});
    };
    refresh();
    const interval = setInterval(refresh, 60000);
    window.addEventListener(unreadChanged, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener(unreadChanged, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [owner]);
  return count;
}

export function NotificationInbox() {
  const owner = useUser().id;
  const action = useAction();
  const [items, setItems] = useState<Notice[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [alertPreferences, setAlertPreferences] = useState({
    citation_alerts: false,
    publication_alerts: false,
  });
  const [topic, setTopic] = useState("");
  const [more, setMore] = useState(false);
  const unread = useUnread(owner);
  async function load() {
    const db = database();
    const [notifications, subscribed, pref] = await Promise.all([
      db
        .from("notifications")
        .select("id,kind,payload,read_at,created_at")
        .eq("user_id", owner)
        .in("kind", noticeKinds)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(30),
      db
        .from("saved_searches")
        .select("id,name,query")
        .eq("user_id", owner)
        .order("name")
        .limit(100),
      db
        .from("user_preferences")
        .select("notifications_enabled,citation_alerts,publication_alerts")
        .eq("user_id", owner)
        .single(),
    ]);
    if (notifications.error || subscribed.error || pref.error)
      throw Error("Notifications could not be loaded.");
    setItems(notifications.data);
    setMore(notifications.data.length === 30);
    setSubscriptions(subscribed.data);
    setEnabled(pref.data.notifications_enabled);
    setAlertPreferences({
      citation_alerts: pref.data.citation_alerts,
      publication_alerts: pref.data.publication_alerts,
    });
  }
  useEffect(() => {
    void action.run(load);
  }, [owner]);
  async function mark(id?: string) {
    let query = database()
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", owner)
      .in("kind", noticeKinds)
      .is("read_at", null);
    if (id) query = query.eq("id", id);
    const { error } = await query;
    if (error) throw Error("Read status could not be saved.");
    setItems((previous) =>
      previous.map((item) =>
        !id || item.id === id
          ? { ...item, read_at: item.read_at ?? new Date().toISOString() }
          : item,
      ),
    );
    window.dispatchEvent(new Event(unreadChanged));
  }
  return (
    <>
      {action.status}
      <section className="form-section">
        <h2>Paper alerts</h2>
        <label className="inline">
          <input
            type="checkbox"
            checked={Boolean(enabled)}
            disabled={enabled === null || action.busy}
            onChange={(event) => {
              const value = event.target.checked;
              void action.run(async () => {
                const { error } = await database()
                  .from("user_preferences")
                  .update({ notifications_enabled: value })
                  .eq("user_id", owner);
                if (error)
                  throw Error("Notification preference could not be saved.");
                setEnabled(value);
              });
            }}
          />{" "}
          In-app notifications
        </label>
        {(
          [
            ["citation_alerts", "New citations of saved papers"],
            [
              "publication_alerts",
              "Corrections, retractions and other notices for saved papers",
            ],
          ] as const
        ).map(([setting, label]) => (
          <label className="inline" key={setting}>
            <input
              type="checkbox"
              checked={alertPreferences[setting]}
              disabled={!enabled || action.busy}
              onChange={(event) => {
                const value = event.target.checked;
                void action.run(async () => {
                  const { error } = await database()
                    .from("user_preferences")
                    .update({ [setting]: value })
                    .eq("user_id", owner);
                  if (error)
                    throw Error("Alert preference could not be saved.");
                  setAlertPreferences((previous) => ({
                    ...previous,
                    [setting]: value,
                  }));
                });
              }}
            />{" "}
            {label}
          </label>
        ))}
        <p className="muted">
          Updates from{" "}
          <Link className="inline-link" href="/following">
            followed authors and journals
          </Link>
          , topics and{" "}
          <Link className="inline-link" href="/search">
            saved searches
          </Link>
          .
        </p>
        <form
          className="search-form"
          onSubmit={(event) => {
            event.preventDefault();
            void action.run(async () => {
              const query = alertQuery.parse({ kind: "topic", q: topic });
              if (
                subscriptions.some((item) => {
                  const parsed = alertQuery.safeParse(item.query);
                  return (
                    parsed.success &&
                    parsed.data.kind === "topic" &&
                    parsed.data.q.toLowerCase() === query.q.toLowerCase()
                  );
                })
              )
                throw Error("You already follow this topic.");
              const { error } = await database()
                .from("saved_searches")
                .insert({ name: query.q, query });
              if (error) throw Error("Topic could not be followed.");
              setTopic("");
              await load();
            });
          }}
        >
          <input
            aria-label="Research topic"
            placeholder="Follow a research topic"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            required
            maxLength={500}
          />
          <button disabled={action.busy}>Follow topic</button>
        </form>
        {subscriptions.map((item) => {
          const parsed = alertQuery.safeParse(item.query);
          if (!parsed.success) return null;
          return (
            <div className="button-row" key={item.id}>
              <span>
                {parsed.data.kind === "topic" ? "Topic" : "Search"} ·{" "}
                {item.name}
              </span>
              <button
                className="quiet"
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    const { error } = await database()
                      .from("saved_searches")
                      .delete()
                      .eq("id", item.id)
                      .eq("user_id", owner);
                    if (error) throw Error("Alert could not be removed.");
                    setSubscriptions((rows) =>
                      rows.filter((row) => row.id !== item.id),
                    );
                  })
                }
              >
                Remove alert
              </button>
            </div>
          );
        })}
      </section>
      <section className="form-section">
        <h2>
          Inbox <small>{unread} unread</small>
        </h2>
        <div className="button-row">
          <button
            disabled={action.busy || !unread}
            onClick={() => void action.run(() => mark())}
          >
            Mark all as read
          </button>
          <button disabled={action.busy} onClick={() => void action.run(load)}>
            Refresh
          </button>
        </div>
        {!items.length && !action.busy && <p>No paper alerts yet.</p>}
        {items.map((item) => {
          const paper = paperSchema.safeParse(item.payload?.paper);
          if (item.kind === "publication_alert") {
            const targetDOI = item.payload.targetDOI;
            const url = safeExternalURL(item.payload.noticeURL);
            if (
              typeof targetDOI !== "string" ||
              typeof item.payload.type !== "string"
            )
              return null;
            return (
              <article className="paper-row" key={item.id}>
                <p className="eyebrow">
                  {item.read_at ? "Read" : "Unread"} · {item.payload.source}
                </p>
                <h3 className="publication-notice-label">
                  {item.payload.type}
                </h3>
                <p>
                  <Link
                    href={
                      "/reader?" +
                      new URLSearchParams({ ref: "doi:" + targetDOI })
                    }
                  >
                    Saved paper · {targetDOI}
                  </Link>
                </p>
                {paper.success &&
                  canonicalPaperId(paper.data) !== "doi:" + targetDOI && (
                    <p>
                      <Link
                        href={readerLink(paper.data)}
                        onClick={() => rememberPaper(paper.data)}
                      >
                        {paper.data.title}
                      </Link>
                    </p>
                  )}
                <div className="button-row">
                  {url && (
                    <a href={url} target="_blank" rel="noreferrer">
                      Original notice ↗
                    </a>
                  )}
                  {!item.read_at && (
                    <button
                      onClick={() => void action.run(() => mark(item.id))}
                    >
                      Mark as read
                    </button>
                  )}
                </div>
              </article>
            );
          }
          if (!paper.success) return null;
          const record = paper.data;
          return (
            <article className="paper-row" key={item.id}>
              <p className="eyebrow">
                {item.read_at ? "Read" : "Unread"} · {item.payload.reason}
              </p>
              <h3>
                <Link
                  href={readerLink(record)}
                  onClick={() => {
                    rememberPaper(record);
                    if (!item.read_at) void mark(item.id).catch(() => {});
                  }}
                >
                  {record.title}
                </Link>
              </h3>
              <p className="muted">
                {[record.journal, record.published, record.sources[0]?.provider]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {!item.read_at && (
                <button onClick={() => void action.run(() => mark(item.id))}>
                  Mark as read
                </button>
              )}
            </article>
          );
        })}
        {more && (
          <button
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const { data, error } = await database()
                  .from("notifications")
                  .select("id,kind,payload,read_at,created_at")
                  .eq("user_id", owner)
                  .in("kind", noticeKinds)
                  .order("created_at", { ascending: false })
                  .order("id", { ascending: false })
                  .range(items.length, items.length + 29);
                if (error)
                  throw Error("More notifications could not be loaded.");
                setMore(data.length === 30);
                setItems((previous) => [
                  ...new Map(
                    [...previous, ...data].map((item) => [item.id, item]),
                  ).values(),
                ]);
              })
            }
          >
            Load older alerts
          </button>
        )}
      </section>
    </>
  );
}
