"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  paperSchema,
  type Paper,
} from "../../../packages/shared-types/src/index";
import type { ReadingProgress } from "../../../packages/shared-types/src/web";
import { database } from "../lib/client";
import { readerLink, rememberPaper } from "./paper-card";
import { useUser } from "./session";

type Entry = ReadingProgress & { paper: Paper };
export function RecentReading() {
  const owner = useUser().id;
  const [status, setStatus] = useState("Loading reading history…");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [history, setHistory] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      const db = database();
      const [prefs, result] = await Promise.all([
        db
          .from("user_preferences")
          .select("history_enabled")
          .eq("user_id", owner)
          .single(),
        db
          .from("reading_progress")
          .select(
            "paper,paper_id,page,fraction,mode,completed,last_opened_at,updated_at",
          )
          .eq("user_id", owner)
          .not("paper", "is", null)
          .order("updated_at", { ascending: false })
          .limit(100),
      ]);
      if (!active) return;
      if (prefs.error || result.error)
        throw Error("Reading history is unavailable.");
      setEntries(
        (result.data ?? []).flatMap((row) => {
          const paper = paperSchema.safeParse(row.paper);
          return paper.success ? [{ ...row, paper: paper.data }] : [];
        }),
      );
      setHistory(prefs.data.history_enabled);
      setStatus("");
    })().catch(() => {
      if (active) setStatus("Reading history is unavailable.");
    });
    return () => {
      active = false;
    };
  }, [owner]);
  if (status) return <p role="status">{status}</p>;
  const recent = entries
    .filter((entry) => entry.last_opened_at)
    .sort((a, b) => b.last_opened_at!.localeCompare(a.last_opened_at!));
  const lists = [
    {
      title: "Continue reading",
      items: entries
        .filter((entry) => !entry.completed && entry.mode !== "abstract")
        .slice(0, 10),
    },
    { title: "Recently viewed", items: history ? recent.slice(0, 25) : [] },
  ];
  return (
    <>
      {lists.map(({ title, items }) => (
        <section className="form-section" key={title}>
          <h2>{title}</h2>
          {title === "Recently viewed" && !history ? (
            <p>
              Enable reading history in{" "}
              <Link className="inline-link" href="/settings">
                Settings
              </Link>{" "}
              to see recently opened papers.
            </p>
          ) : items.length === 0 ? (
            <p>No papers here yet.</p>
          ) : (
            items.map((item) => (
              <article className="paper-row" key={item.paper_id}>
                <h3>
                  <Link
                    href={readerLink(item.paper)}
                    onClick={() => rememberPaper(item.paper)}
                  >
                    {item.paper.title}
                  </Link>
                </h3>
                <p className="muted">
                  {item.mode === "pdf"
                    ? `PDF · Page ${item.page + 1}`
                    : item.mode === "full"
                      ? "Full text"
                      : "Abstract"}
                  {item.completed ? " · Completed" : ""}
                </p>
              </article>
            ))
          )}
        </section>
      ))}
    </>
  );
}
