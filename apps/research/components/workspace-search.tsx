"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  workspaceGroups,
  type WorkspaceGroup,
  type WorkspaceSearch,
} from "../../../packages/shared-types/src/workspace";
import { api } from "../lib/client";
import { rememberPaper } from "./paper-card";
import { Heading } from "./common";

export function useWorkspaceSearch(
  input: string,
  group?: WorkspaceGroup,
  enabled = true,
) {
  const query = input.trim();
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{
    key: string;
    result: WorkspaceSearch | null;
    error: string;
  }>();
  const key = JSON.stringify([query, group, attempt]);
  const canSearch = enabled && query.length >= 2 && !query.includes("*");
  useEffect(() => {
    if (!canSearch) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        q: query,
        ...(group ? { group } : {}),
      });
      void api<WorkspaceSearch>("/v1/workspace-search?" + params, {
        signal: controller.signal,
      })
        .then((result) => {
          if (!controller.signal.aborted)
            setSettled({ key, result, error: "" });
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setSettled({
              key,
              result: null,
              error: "Workspace search is temporarily unavailable.",
            });
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, group, key, canSearch]);
  const current = canSearch && settled?.key === key ? settled : undefined;
  return {
    result: current?.result ?? null,
    error:
      enabled && query.includes("*")
        ? "Use words or identifiers without wildcards."
        : (current?.error ?? ""),
    loading: canSearch && !current,
    retry: () => setAttempt((value) => value + 1),
  };
}

function Highlight({ text, query }: { text: string; query: string }) {
  const position = text.toLowerCase().indexOf(query.toLowerCase());
  if (position < 0 || !query) return text;
  return (
    <>
      {text.slice(0, position)}
      <mark>{text.slice(position, position + query.length)}</mark>
      {text.slice(position + query.length)}
    </>
  );
}

export function WorkspaceSearchPage({
  initialQuery,
  initialGroup,
}: {
  initialQuery: string;
  initialGroup?: WorkspaceGroup;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [group, setGroup] = useState<WorkspaceGroup | "all">(
    initialGroup ?? "all",
  );
  const search = useWorkspaceSearch(query, group === "all" ? undefined : group);
  return (
    <>
      <Heading eyebrow="YOUR RESEARCH SPACE" title="Search workspace">
        Search saved publications, projects, annotations, dataset links, and
        project bibliographies.
      </Heading>
      <div className="filters">
        <label>
          Search your saved work
          <input
            autoComplete="off"
            type="search"
            maxLength={120}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label>
          Result type
          <select
            value={group}
            onChange={(event) =>
              setGroup(event.target.value as WorkspaceGroup | "all")
            }
          >
            <option value="all">All types</option>
            {workspaceGroups.map((key) => (
              <option key={key} value={key}>
                {key[0]!.toUpperCase() + key.slice(1)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {search.loading && <p role="status">Searching your workspace…</p>}
      {!search.loading && query.trim().length < 2 && (
        <p className="muted">Enter at least two characters.</p>
      )}
      {search.error && (
        <p role="alert" className="notice error">
          {search.error} <button onClick={search.retry}>Retry</button>
        </p>
      )}
      {search.result && (
        <>
          {search.result.unavailable.length > 0 && (
            <p role="status">
              Some results are unavailable in{" "}
              {search.result.unavailable.join(", ")}.{" "}
              <button onClick={search.retry}>Retry</button>
            </p>
          )}
          {!Object.values(search.result.groups).some(
            (items) => items.length,
          ) && <p role="status">No results in the available sections.</p>}
          {workspaceGroups.map((key) => {
            const items = search.result?.groups[key];
            return items?.length ? (
              <section className="form-section workspace-results" key={key}>
                <h2>{key[0]!.toUpperCase() + key.slice(1)}</h2>
                <ul>
                  {items.map((item) => (
                    <li key={item.id}>
                      <Link
                        className="inline-link"
                        href={item.href}
                        onClick={
                          item.paper
                            ? () => rememberPaper(item.paper!)
                            : undefined
                        }
                      >
                        <Highlight text={item.title} query={query.trim()} />
                      </Link>
                      {item.detail && (
                        <p className="muted">
                          <Highlight text={item.detail} query={query.trim()} />
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null;
          })}
        </>
      )}
    </>
  );
}
