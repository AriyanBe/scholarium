"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  researchDisciplines,
  safeExternalURL,
  type AuthorTimeline,
} from "../../../packages/shared-types/src/web";
import { api, database } from "../lib/client";
import { Empty, Heading, useAction } from "./common";
import { PaperCard } from "./paper-card";

export function AuthorPublications() {
  const id = useSearchParams().get("id");
  return <Timeline key={id} id={id} />;
}

function Timeline({ id }: { id: string | null }) {
  const [result, setResult] = useState<AuthorTimeline | null>(null);
  const [following, setFollowing] = useState(false);
  const [applied, setApplied] = useState("");
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const action = useAction();
  async function load(params: URLSearchParams, signal?: AbortSignal) {
    const timeline = await api<AuthorTimeline>(
      "/v1/author-timeline?" + params,
      { signal },
    );
    if (!signal?.aborted) setResult(timeline);
    return timeline;
  }
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void action.run(async () => {
      const timeline = await load(
        new URLSearchParams({ id }),
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const { data, error } = await database()
        .from("research_follows")
        .select("id")
        .eq("kind", "author")
        .eq("provider_id", timeline.id)
        .limit(1)
        .abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (error) throw error;
      setFollowing(Boolean(data.length));
    });
    return () => controller.abort();
  }, [id]);
  if (!id)
    return (
      <Empty title="Choose an author.">
        <Link href="/following">Find authors in Following</Link>
      </Empty>
    );
  return (
    <>
      <Link href="/following">← Find authors</Link>
      {action.status}
      {action.busy && !result && <p role="status">Loading author timeline…</p>}
      {result && (
        <>
          <Heading eyebrow="AUTHOR PUBLICATIONS" title={result.name}>
            {result.affiliations.join(" · ") ||
              "Affiliation information unavailable."}
          </Heading>
          <div className="button-row">
            <a
              href={`https://openalex.org/${result.id}`}
              target="_blank"
              rel="noreferrer"
            >
              OpenAlex {result.id} ↗
            </a>
            {safeExternalURL(result.orcid) && (
              <a href={result.orcid!} target="_blank" rel="noreferrer">
                ORCID ↗
              </a>
            )}
            <button
              disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  const response = following
                    ? await database()
                        .from("research_follows")
                        .delete()
                        .eq("kind", "author")
                        .eq("provider_id", result.id)
                    : await database()
                        .from("research_follows")
                        .insert({
                          kind: "author",
                          provider_id: result.id,
                          label: result.name,
                        });
                  if (response.error) throw response.error;
                  setFollowing(!following);
                })
              }
            >
              {following ? "Unfollow author" : "Follow author"}
            </button>
          </div>
          {result.years.length > 0 && (
            <details className="form-section">
              <summary>Publications by year reported by OpenAlex</summary>
              <ul>
                {result.years.map((year) => (
                  <li key={year.year}>
                    {year.year} · {year.count}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <form
            className="filters"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              void action.run(async () => {
                const params = new URLSearchParams({ id: result.id });
                const discipline = String(fields.get("discipline") ?? "");
                const source = String(fields.get("source") ?? "").trim();
                if (discipline) params.set("discipline", discipline);
                if (source) {
                  if (!/^S\d{1,20}$/.test(source))
                    throw Error("Enter an OpenAlex journal ID such as S123.");
                  params.set("sourceId", source);
                }
                await load(params);
                setCursors([null]);
                setApplied(params.toString());
              });
            }}
          >
            <label>
              Discipline
              <select name="discipline">
                <option value="">Any discipline</option>
                {Object.entries(researchDisciplines).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              OpenAlex journal ID
              <input name="source" maxLength={21} />
            </label>
            <button disabled={action.busy}>Filter publications</button>
          </form>
          <p className="muted">
            The timeline uses the author’s persistent OpenAlex identifier.
            Indexing gaps and attribution errors can affect coverage.
          </p>
          {result.topics.length > 0 && (
            <details className="form-section">
              <summary>Research topics on this page</summary>
              <ul>
                {result.topics.map((topic) => (
                  <li key={topic.name}>
                    {topic.name} · {topic.count}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {result.coauthors.length > 0 && (
            <details className="form-section">
              <summary>Coauthors on this page</summary>
              <ul>
                {result.coauthors.map((author) => (
                  <li key={author.id}>
                    <Link
                      href={"/author?" + new URLSearchParams({ id: author.id })}
                    >
                      {author.name}
                    </Link>{" "}
                    · {author.count}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {!result.papers.length && (
            <Empty title="No matching publications on this page.">
              Review the filters or try the next page if available.
            </Empty>
          )}
          {result.papers.map((paper) => (
            <PaperCard key={paper.id} paper={paper} />
          ))}
          {(result.next || cursors.length > 1) && (
            <nav className="button-row" aria-label="Author publications pages">
              <button
                disabled={action.busy || cursors.length < 2}
                onClick={() =>
                  void action.run(async () => {
                    const params = new URLSearchParams(
                      applied || { id: result.id },
                    );
                    const previous = cursors.at(-2);
                    if (previous) params.set("cursor", previous);
                    await load(params);
                    setCursors(cursors.slice(0, -1));
                  })
                }
              >
                Newer publications
              </button>
              <button
                disabled={action.busy || !result.next}
                onClick={() =>
                  void action.run(async () => {
                    if (!result.next) return;
                    const params = new URLSearchParams(
                      applied || { id: result.id },
                    );
                    params.set("cursor", result.next);
                    await load(params);
                    setCursors([...cursors, result.next]);
                  })
                }
              >
                Older publications
              </button>
            </nav>
          )}
        </>
      )}
    </>
  );
}
