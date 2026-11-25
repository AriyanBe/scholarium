"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { publicationFeed } from "../lib/publication-feed";
import { useOwnProfile } from "./session";
import {
  canonicalPaperId,
  type FeedResult,
} from "../../../packages/shared-types/src/web";
import { Heading, Empty } from "./common";
import { PaperCard } from "./paper-card";
export function Discovery() {
  const [category, setCategory] = useState("for-you");
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState<FeedResult | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const {
    profile: { interests },
  } = useOwnProfile();
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    void publicationFeed<FeedResult>(
      `/v1/feed?category=${category}&page=${page}`,
    )
      .then((next) => {
        if (!active) return;
        setResult((current) =>
          page === 1 || !current
            ? next
            : {
                ...next,
                papers: [
                  ...new Map(
                    [...current.papers, ...next.papers].map((p) => [
                      canonicalPaperId(p),
                      p,
                    ]),
                  ).values(),
                ],
              },
        );
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Could not load publications.",
          );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [category, page, revision]);
  function select(value: string) {
    setBusy(true);
    setError("");
    setResult(null);
    setCategory(value);
    setPage(1);
    refresh((n) => n + 1);
  }
  const papers = result?.papers ?? [];
  return (
    <>
      <Heading
        eyebrow="YOUR DAILY PERSPECTIVE"
        title="Room for discovery."
        action={
          <button onClick={() => select(category)} disabled={busy}>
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
      <div
        className="tabs discovery-tabs"
        role="group"
        aria-label="Feed filters"
      >
        {Object.entries({
          "for-you": "For you",
          latest: "Latest",
          reviews: "Reviews",
          preprints: "Preprints",
        }).map(([key, t]) => (
          <button
            key={t}
            aria-pressed={key === category}
            onClick={() => key !== category && select(key)}
          >
            {t}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={() => refresh((n) => n + 1)}>Retry</button>
        </p>
      )}
      {result?.warnings.map((w) => (
        <div className="notice" key={w}>
          {w}
        </div>
      ))}
      <div className="two-column">
        <section aria-label="Research feed">
          {busy && (
            <p className="loading" role="status">
              Gathering publications from scientific sources…
            </p>
          )}
          {!busy && !error && result && !papers.length && (
            <Empty title="No matching publications yet.">
              {category === "for-you"
                ? "Follow an author or journal, or refine your research interests in Settings."
                : "Try another category or refresh for newer results."}
            </Empty>
          )}
          {papers.map((p) => (
            <PaperCard paper={p} key={p.id} />
          ))}
          {result?.nextPage && (
            <button
              disabled={busy || !!error}
              onClick={() => setPage(result.nextPage!)}
            >
              {category === "for-you"
                ? "Load more recommendations"
                : "Load more publications"}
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
            <Link href="/settings">Refine your interests</Link>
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
              Explore scientific news
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}
