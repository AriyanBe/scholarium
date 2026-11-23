"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { database } from "../lib/client";
import { useAction } from "./common";

type Snapshot = {
  id: string;
  title: string;
  kind: "graph" | "comparison";
  created_at: string;
};

export function ProjectResearchSnapshots({ project }: { project: string }) {
  const [rows, setRows] = useState<Snapshot[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const action = useAction();
  async function load(position: number) {
    const { data, error } = await database()
      .from("project_entries")
      .select("id,title,kind,created_at")
      .eq("project_id", project)
      .in("kind", ["graph", "comparison"])
      .order("created_at", { ascending: false })
      .order("id")
      .range(position * 20, position * 20 + 20);
    if (error) throw error;
    setRows(data.slice(0, 20) as Snapshot[]);
    setMore(data.length > 20);
    setPage(position);
  }
  useEffect(() => {
    void action.run(() => load(0));
  }, [project]);
  return (
    <section className="form-section">
      <h3>Research snapshots</h3>
      <nav
        className="button-row research-tools"
        aria-label="Project research tools"
      >
        <Link href={"/graph?" + new URLSearchParams({ project })}>
          Map project papers
        </Link>
        <Link href={"/compare?" + new URLSearchParams({ project })}>
          Compare project papers
        </Link>
      </nav>
      {action.status}
      {action.busy && <p role="status">Loading project snapshots…</p>}
      {!action.busy && !rows.length && (
        <p className="muted">No graph or comparison snapshots on this page.</p>
      )}
      <ul>
        {rows.map((item) => (
          <li key={item.id} className="button-row">
            <Link
              href={
                (item.kind === "graph" ? "/graph?" : "/compare?") +
                new URLSearchParams({ project, artifact: item.id })
              }
            >
              {item.title}
            </Link>
            <small className="muted">
              {item.kind === "graph" ? "Graph" : "Comparison"}
            </small>
            <button
              type="button"
              className="text-button"
              disabled={action.busy}
              onClick={() => {
                if (!confirm("Remove this saved snapshot?")) return;
                void action.run(async () => {
                  const { data, error } = await database()
                    .from("project_entries")
                    .delete()
                    .eq("project_id", project)
                    .eq("id", item.id)
                    .select("id")
                    .maybeSingle();
                  if (error) throw error;
                  if (!data) throw Error("The snapshot is unavailable.");
                  await load(rows.length === 1 && page > 0 ? page - 1 : page);
                }, "Snapshot removed.");
              }}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      {(page > 0 || more) && (
        <div className="button-row">
          <button
            type="button"
            disabled={!page || action.busy}
            onClick={() => void action.run(() => load(page - 1))}
          >
            Newer snapshots
          </button>
          <button
            type="button"
            disabled={!more || action.busy}
            onClick={() => void action.run(() => load(page + 1))}
          >
            Older snapshots
          </button>
        </div>
      )}
    </section>
  );
}
