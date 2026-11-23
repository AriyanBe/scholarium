"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type {
  ComparisonColumn,
  ResearchArtifact,
} from "../../../packages/shared-types/src/intelligence";
import { api, database } from "../lib/client";
import { useOwnProfile } from "./session";
import { useAction } from "./common";

export function useResearchWorkspace(
  kind: ResearchArtifact["kind"],
  restore: (artifact: ResearchArtifact) => void,
) {
  const params = useSearchParams();
  const project = params.get("project") ?? "";
  const artifact = params.get("artifact") ?? "";
  const [savedTitle, setSavedTitle] = useState("");
  const [restoreError, setRestoreError] = useState("");
  const [restoring, setRestoring] = useState(Boolean(artifact));
  useEffect(() => {
    if (!project || !artifact) return;
    const controller = new AbortController();
    void api<{ title: string; artifact: ResearchArtifact }>(
      "/v1/research-artifact?" + new URLSearchParams({ project, id: artifact }),
      { signal: controller.signal },
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.artifact.kind !== kind)
          throw Error("This is a different type of saved workspace.");
        restore(result.artifact);
        setSavedTitle(result.title);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setRestoreError(
            error instanceof Error
              ? error.message
              : "Unable to open the snapshot.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setRestoring(false);
      });
    return () => controller.abort();
  }, [artifact, kind, project]);
  return {
    project,
    savedTitle,
    restoreError,
    restoring: Boolean(project && artifact && restoring),
  };
}

type Scope = {
  title: string;
  next: number | null;
  papers: ComparisonColumn["paper"][];
};
export function ResearchPaperPicker({
  project,
  onPick,
  onMap,
  disabled,
}: {
  project: string;
  onPick(ref: string): void;
  onMap?(scope: Scope): void;
  disabled?: boolean;
}) {
  const [scope, setScope] = useState<Scope | null>(null);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState("");
  const action = useAction();
  function load(signal?: AbortSignal) {
    return action.run(async () => {
      const query = new URLSearchParams({ offset: String(offset) });
      if (project) query.set("project", project);
      const next = await api<Scope>("/v1/research-papers?" + query, { signal });
      if (signal?.aborted) return;
      setScope(next);
      setSelected("");
    });
  }
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [project, offset]);
  return (
    <section className="form-section">
      <h2>
        {scope?.title ?? (project ? "Project papers" : "Personal library")}
      </h2>
      {action.busy ? <p role="status">Loading saved papers…</p> : action.status}
      {!scope && !action.busy && (
        <button type="button" onClick={() => void load()}>
          Retry loading papers
        </button>
      )}
      {scope &&
        (scope.papers.length ? (
          <div className="button-row">
            <label>
              Saved paper
              <select
                value={selected}
                onChange={(event) => setSelected(event.target.value)}
              >
                <option value="">Choose a paper</option>
                {scope.papers.map((paper) => (
                  <option key={paper.ref} value={paper.ref}>
                    {paper.title}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={!selected || disabled || action.busy}
              onClick={() => onPick(selected)}
            >
              Use selected paper
            </button>
            {onMap && (
              <button
                type="button"
                disabled={disabled || action.busy}
                onClick={() => onMap(scope)}
              >
                Map this page of papers
              </button>
            )}
          </div>
        ) : (
          <p className="muted">
            There are no papers on this page. You can add a paper by identifier
            below.
          </p>
        ))}
      {scope && (offset > 0 || scope.next !== null) && (
        <div className="button-row">
          <button
            type="button"
            disabled={!offset || action.busy}
            onClick={() => setOffset(Math.max(0, offset - 40))}
          >
            Previous saved papers
          </button>
          <button
            type="button"
            disabled={scope.next === null || action.busy}
            onClick={() => setOffset(scope.next ?? offset)}
          >
            Next saved papers
          </button>
        </div>
      )}
    </section>
  );
}

export function SaveResearchArtifact({
  project,
  artifact,
  defaultTitle,
  disabled,
}: {
  project: string;
  artifact(): ResearchArtifact;
  defaultTitle: string;
  disabled: boolean;
}) {
  const { user } = useOwnProfile();
  const [choice, setChoice] = useState(project);
  const [projects, setProjects] = useState<{ id: string; title: string }[]>([]);
  const [title, setTitle] = useState("");
  const action = useAction();
  return (
    <details
      className="form-section"
      onToggle={(event) => {
        if (!event.currentTarget.open) return;
        void action.run(async () => {
          const { data, error } = await database()
            .from("research_projects")
            .select("id,title")
            .eq("user_id", user.id)
            .eq("archived", false)
            .order("title")
            .limit(50);
          if (error) throw error;
          setProjects(data);
        });
      }}
    >
      <summary>Save a snapshot to a project</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void action.run(async () => {
            await api("/v1/research-artifact", {
              method: "POST",
              body: JSON.stringify({
                project: choice,
                title: title.trim() || defaultTitle,
                artifact: artifact(),
              }),
            });
          }, "Snapshot saved to your private project.");
        }}
      >
        <label>
          Project
          <select
            value={choice}
            onChange={(event) => setChoice(event.target.value)}
            required
          >
            <option value="">Choose a private project</option>
            {projects.map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Snapshot title
          <input
            value={title}
            placeholder={defaultTitle}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
          />
        </label>
        <div className="button-row">
          <button
            type="submit"
            disabled={
              !choice ||
              disabled ||
              action.busy ||
              !projects.some(({ id }) => id === choice)
            }
          >
            Save snapshot
          </button>
          <Link href="/projects">Go to projects</Link>
        </div>
        {action.status}
      </form>
    </details>
  );
}
