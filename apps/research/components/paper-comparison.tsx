"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  comparisonCell,
  comparisonDocument,
  comparisonFields,
  comparisonKeys,
  type ComparisonCell,
  type ComparisonColumn,
  type ComparisonEvidence,
} from "../../../packages/shared-types/src/intelligence";
import { api, download } from "../lib/client";
import { paperHref } from "../lib/reader-tabs";
import { comparisonSignals, exportComparison } from "../lib/intelligence";
import { Heading } from "./common";
import {
  ResearchPaperPicker,
  SaveResearchArtifact,
  useResearchWorkspace,
} from "./research-workspace";

type EvidenceResponse = {
  column: ComparisonColumn;
  sources: ComparisonEvidence[];
  warning: string;
};
const evidenceKey = (ref: string) => new URLSearchParams({ ref }).toString();

export function PaperComparison() {
  const params = useSearchParams();
  return (
    <ComparisonWorkspace
      key={params.toString()}
      initialRefs={params.getAll("ref").slice(0,10)}
    />
  );
}

function ComparisonWorkspace({ initialRefs }: { initialRefs: string[] }) {
  const [columns, setColumns] = useState<ComparisonColumn[]>([]);
  const [sources, setSources] = useState<Record<string, ComparisonEvidence[]>>(
    {},
  );
  const [warnings, setWarnings] = useState<Record<string, string>>({});
  const [observations, setObservations] = useState("");
  const [ref, setRef] = useState(initialRefs[0]??"");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{
    ref: string;
    field: ComparisonCell["field"];
  } | null>(null);
  const request = useRef<AbortController | null>(null);
  const workspace = useResearchWorkspace("comparison", (artifact) => {
    if (artifact.kind !== "comparison") return;
    setColumns(artifact.comparison.columns);
    setObservations(artifact.comparison.observations);
    setSources(
      Object.fromEntries(
        artifact.comparison.columns.map(({ paper, cells }) => [
          paper.ref,
          cells.map(({ source }) => source),
        ]),
      ),
    );
  });
  async function add(input: string) {
    if (request.current || columns.length >= 10) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const response = await api<EvidenceResponse>(
        "/v1/comparison-evidence?" + evidenceKey(input),
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      const key = response.column.paper.ref;
      if (
        columns.some(
          ({ paper }) =>
            paper.ref === key ||
            Boolean(paper.doi && paper.doi === response.column.paper.doi),
        )
      ) {
        setError("This paper is already in the comparison.");
        return;
      }
      setColumns((current) => [...current, response.column]);
      setSources((current) => ({ ...current, [key]: response.sources }));
      setWarnings((current) => ({ ...current, [key]: response.warning }));
      setRef("");
    } catch (failure) {
      if (!controller.signal.aborted)
        setError(
          failure instanceof Error
            ? failure.message
            : "Could not load the paper.",
        );
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    let active=true;
    void (async()=>{for(const ref of new Set(initialRefs)){if(!active)break;await add(ref)}})();
    return () => {
      active=false;
      request.current?.abort();
      request.current = null;
    };
  }, []);
  const valid = comparisonDocument.safeParse({ columns, observations });
  const signals = comparisonSignals({ columns });
  const editing = columns.find(({ paper }) => paper.ref === edit?.ref);
  return (
    <>
      <Heading
        eyebrow="SCIENTIFIC INTELLIGENCE"
        title={workspace.savedTitle || "Compare papers"}
      >
        Compare two to ten papers and trace each entry back to its source.
      </Heading>
      {workspace.restoring && (
        <p role="status">Loading the saved comparison…</p>
      )}
      {workspace.restoreError && (
        <p role="alert" className="notice error">
          {workspace.restoreError}
        </p>
      )}
      <ResearchPaperPicker
        project={workspace.project}
        onPick={(input) => void add(input)}
        disabled={busy || columns.length >= 10 || workspace.restoring}
      />
      <form
        className="search-form"
        onSubmit={(event) => {
          event.preventDefault();
          void add(ref);
        }}
      >
        <label>
          DOI, PMID, PMCID or OpenAlex work ID
          <input
            value={ref}
            maxLength={400}
            required
            onChange={(event) => setRef(event.target.value)}
          />
        </label>
        <button
          type="submit"
          disabled={
            !ref.trim() || busy || columns.length >= 10 || workspace.restoring
          }
        >
          Add paper
        </button>
      </form>
      {busy && <p role="status">Checking available evidence…</p>}
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      <p className="muted" role="status">
        {columns.length} of 10 papers selected. Source excerpts are drawn from
        explicitly labeled sections when available.
      </p>
      {columns.length > 0 && (
        <>
          <p className="muted">
            Scroll the table to see additional papers. Use Edit to add a finding
            and a source locator.
          </p>
          <div
            className="comparison-scroll"
            tabIndex={0}
            role="region"
            aria-label="Scrollable paper comparison"
          >
            <table>
              <caption className="sr-only">Paper metadata and evidence</caption>
              <thead>
                <tr>
                  <th scope="col">Evidence</th>
                  {columns.map(({ paper }) => (
                    <th scope="col" key={paper.ref}>
                      <Link href={paperHref(paper.ref)}>{paper.title}</Link>
                      <button
                        type="button"
                        className="text-button"
                        aria-label={`Remove ${paper.title} from comparison`}
                        onClick={() => {
                          setColumns((current) =>
                            current.filter(
                              (entry) => entry.paper.ref !== paper.ref,
                            ),
                          );
                          if (edit?.ref === paper.ref) setEdit(null);
                        }}
                      >
                        Remove
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Publication</th>
                  {columns.map(({ paper }) => (
                    <td key={paper.ref}>
                      <p>
                        {[paper.authors, paper.journal, paper.published]
                          .filter(Boolean)
                          .join(" · ") || "Metadata unavailable"}
                      </p>
                      {paper.doi && <p>DOI {paper.doi}</p>}
                      <p>
                        {paper.citations === null
                          ? "Citation count unavailable"
                          : `${paper.citations} indexed citations`}
                      </p>
                      {warnings[paper.ref] && (
                        <small className="muted">{warnings[paper.ref]}</small>
                      )}
                    </td>
                  ))}
                </tr>
                {comparisonKeys.map((field) => (
                  <tr key={field}>
                    <th scope="row">{comparisonFields[field]}</th>
                    {columns.map(({ paper, cells }) => {
                      const cell = cells.find((value) => value.field === field);
                      return (
                        <td key={paper.ref}>
                          {cell ? (
                            <>
                              <p>{cell.text}</p>
                              <small>
                                {cell.origin} ·{" "}
                                <a
                                  href={cell.source.url}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {cell.source.locator} ↗
                                </a>
                              </small>
                            </>
                          ) : (
                            <p className="muted">Evidence unavailable</p>
                          )}
                          {edit?.ref === paper.ref &&
                          edit.field === field &&
                          editing ? (
                            <EvidenceEditor
                              key={`${paper.ref}:${field}`}
                              field={field}
                              cell={cell}
                              sources={sources[paper.ref] ?? []}
                              cancel={() => setEdit(null)}
                              save={(value) => {
                                setColumns((current) =>
                                  current.map((entry) =>
                                    entry.paper.ref === paper.ref
                                      ? {
                                          ...entry,
                                          cells: [
                                            ...entry.cells.filter(
                                              (prior) => prior.field !== field,
                                            ),
                                            ...(value ? [value] : []),
                                          ],
                                        }
                                      : entry,
                                  ),
                                );
                                setEdit(null);
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              className="text-button"
                              aria-label={`Edit ${comparisonFields[field]} for ${paper.title}`}
                              onClick={() => setEdit({ ref: paper.ref, field })}
                            >
                              Edit
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <section className="form-section">
            <h2>Cross-paper observations</h2>
            {signals.map(({ field, pair }) => (
              <div className="notice" key={field}>
                <strong>
                  Automated wording flag for {comparisonFields[field]}
                </strong>
                <p>
                  These excerpts contain opposing directional words and some
                  shared terms. Check whether they describe the same outcome,
                  population and conditions.
                </p>
                <ul>
                  {pair.map(({ title, entry }) => (
                    <li key={title}>
                      {title} · {entry.text}{" "}
                      <a
                        href={entry.source.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {entry.source.locator} ↗
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <label>
              Similarities, differences or possible conflicts
              <textarea
                value={observations}
                onChange={(event) => setObservations(event.target.value)}
                rows={4}
                maxLength={6000}
              />
            </label>
            <p className="muted">
              Record your interpretation here. Compare the population, method
              and outcome before treating a difference as a contradiction.
            </p>
            <div className="button-row">
              {(["markdown", "csv"] as const).map((format) => (
                <button
                  key={format}
                  type="button"
                  disabled={!valid.success || busy}
                  onClick={() => {
                    if (valid.success)
                      download(
                        "paper-comparison." +
                          (format === "markdown" ? "md" : "csv"),
                        exportComparison(valid.data, format),
                        format === "markdown" ? "text/markdown" : "text/csv",
                      );
                  }}
                >
                  Export {format === "markdown" ? "Markdown" : "CSV"}
                </button>
              ))}
            </div>
          </section>
          <SaveResearchArtifact
            project={workspace.project}
            defaultTitle="Paper comparison"
            disabled={!valid.success || busy}
            artifact={() => ({
              version: 1,
              kind: "comparison",
              comparison: { columns, observations },
            })}
          />
        </>
      )}
    </>
  );
}

function EvidenceEditor({
  field,
  cell,
  sources,
  cancel,
  save,
}: {
  field: ComparisonCell["field"];
  cell?: ComparisonCell;
  sources: ComparisonEvidence[];
  cancel(): void;
  save(value: ComparisonCell | null): void;
}) {
  const [text, setText] = useState(cell?.text ?? "");
  const [choice, setChoice] = useState("manual");
  const [url, setURL] = useState(cell?.source.url ?? "");
  const [locator, setLocator] = useState(cell?.source.locator ?? "");
  const [error, setError] = useState("");
  return (
    <form
      className="comparison-edit"
      onSubmit={(event) => {
        event.preventDefault();
        const source =
          choice === "manual"
            ? { kind: "user source", url: url.trim(), locator: locator.trim() }
            : sources[Number(choice)];
        const result = comparisonCell.safeParse({
          field,
          text,
          source,
          origin: "researcher entry",
        });
        if (!result.success) {
          setError(
            "Enter the evidence, an HTTPS source and a passage or page locator.",
          );
          return;
        }
        save(result.data);
      }}
    >
      <label>
        Evidence
        <textarea
          autoFocus
          value={text}
          rows={4}
          maxLength={600}
          required
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      {sources.length > 0 && (
        <label>
          Evidence source
          <select
            value={choice}
            onChange={(event) => setChoice(event.target.value)}
          >
            <option value="manual">Provide a source or page</option>
            {sources.map((source, index) => (
              <option key={index} value={index}>
                {source.locator}
              </option>
            ))}
          </select>
        </label>
      )}
      {choice === "manual" && (
        <>
          <label>
            HTTPS source URL
            <input
              type="url"
              value={url}
              onChange={(event) => setURL(event.target.value)}
              required
              maxLength={1600}
            />
          </label>
          <label>
            Source locator
            <input
              value={locator}
              onChange={(event) => setLocator(event.target.value)}
              placeholder="Page 5, Results, paragraph 2"
              required
              maxLength={220}
            />
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="button-row">
        <button type="submit">Save evidence</button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        {cell && (
          <button type="button" onClick={() => save(null)}>
            Clear evidence
          </button>
        )}
      </div>
    </form>
  );
}
