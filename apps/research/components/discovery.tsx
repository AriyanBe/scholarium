"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, ArrowRight } from "lucide-react";
import { api, database } from "../lib/client";
import type { FeedResult } from "../../../packages/shared-types/src/web";
import { Heading, Empty, useAction } from "./common";
import { PaperCard } from "./paper-card";
export function Discovery() {
  const [result, setResult] = useState<FeedResult | null>(null),
    [tab, setTab] = useState("For you"),
    [interests, setInterests] = useState<string[]>([]);
  const action = useAction();
  async function load() {
    await action.run(async () => {
      const [result, prefs] = await Promise.all([
        api<FeedResult>("/v1/feed"),
        database().from("user_preferences").select("interests").single(),
      ]);
      if (prefs.error) throw prefs.error;
      setResult(result);
      setInterests(prefs.data?.interests ?? []);
    });
  }
  async function loadMore(page: number) {
    await action.run(async () => {
      const next = await api<FeedResult>("/v1/feed?page=" + page);
      setResult((current) =>
        current
          ? {
              ...next,
              warnings: [...new Set([...current.warnings, ...next.warnings])],
              papers: [
                ...new Map(
                  [...current.papers, ...next.papers].map((paper) => [
                    paper.id,
                    paper,
                  ]),
                ).values(),
              ],
            }
          : next,
      );
    });
  }
  useEffect(() => {
    void load();
  }, []);
  const papers =
    result?.papers.filter((p) =>
      tab === "Preprints"
        ? p.kind === "preprint"
        : tab === "Reviews"
          ? p.kind === "review"
          : true,
    ) ?? [];
  if (tab === "Latest")
    papers.sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""));
  return (
    <>
      <Heading
        eyebrow="YOUR DAILY PERSPECTIVE"
        title="Room for discovery."
        action={
          <button onClick={() => void load()} disabled={action.busy}>
            <RefreshCw size={14} /> Refresh
          </button>
        }
      >
        New questions. Original research. A little closer to understanding.
      </Heading>
      <nav className="button-row research-tools" aria-label="Research tools">
        <Link href="/graph">Explore the knowledge graph</Link>
        <Link href="/compare">Compare papers</Link>
      </nav>
      <div className="tabs" aria-label="Feed filters">
        {["For you", "Latest", "Reviews", "Preprints"].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {action.status}
      {result?.warnings.map((w) => (
        <div className="notice" key={w}>
          {w}
        </div>
      ))}
      <div className="two-column">
        <section aria-label="Research feed">
          {action.busy && (
            <p className="loading" role="status">
              Gathering publications from scientific sources…
            </p>
          )}
          {!action.busy && !papers.length && (
            <Empty title="Follow a question.">
              Choose your interests in Settings, or search the literature to
              begin.
            </Empty>
          )}
          {papers.map((p) => (
            <PaperCard paper={p} key={p.id} />
          ))}
          {result?.nextPage && (
            <button
              disabled={action.busy}
              onClick={() => void loadMore(result.nextPage!)}
            >
              Load more recommendations
            </button>
          )}
        </section>
        <aside className="discovery-aside">
          <div className="side-note">
            <p className="eyebrow">MAKE IT YOURS</p>
            <h3>
              A feed shaped
              <br />
              by your curiosity.
            </h3>
            <p>
              Tell us what you’re exploring. Your interests and followed sources
              guide what appears here.
            </p>
            <Link href="/settings">
              Refine your interests <ArrowRight size={12} />
            </Link>
          </div>
          <div className="side-section">
            <h3>Your interests</h3>
            {interests.length ? (
              <div className="tag-list">
                {interests.map((t) => (
                  <span className="tag" key={t}>
                    {t}
                  </span>
                ))}
              </div>
            ) : (
              <p>No interests chosen yet.</p>
            )}
          </div>
          <div className="side-section">
            <h3>Read with context</h3>
            <p>
              Preprints are labeled. Original sources stay visible. An access
              link is a route to a paper, not a promise of access.
            </p>
            <Link className="inline-link" href="/news">
              Explore scientific news ↗
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}
