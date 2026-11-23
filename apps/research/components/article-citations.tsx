"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { Paper } from "../../../packages/shared-types/src/index";
import type { ArticleReference } from "../../../packages/shared-types/src/web";
import { api, savePaper } from "../lib/client";
import { readerLink, rememberPaper } from "./paper-card";
import { useAction } from "./common";

export function CitationMarker({
  label,
  references,
  onOpen,
}: {
  label: string;
  references: ArticleReference[];
  onOpen(): void;
}) {
  const tooltip = useId();
  return (
    <span className="citation-marker">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-describedby={tooltip}
        onClick={onOpen}
      >
        {label}
      </button>
      <span className="citation-preview" id={tooltip} role="tooltip">
        {references.length
          ? references.slice(0, 4).map((ref) => (
              <span key={ref.id}>
                <strong>
                  {ref.title || ref.original || "Untitled reference"}
                </strong>
                {[
                  ref.authors.slice(0, 3).join(", "),
                  ref.journal,
                  ref.year,
                  ref.doi,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            ))
          : "The article supplies no details for this reference."}
      </span>
    </span>
  );
}

export function CitationDetails({
  references,
  onClose,
}: {
  references: ArticleReference[];
  onClose(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [selected, select] = useState(0);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [lookup, setLookup] = useState("");
  const action = useAction();
  const reference = references[selected];
  const identifier = reference?.doi
    ? "doi:" + reference.doi
    : reference?.pmid
      ? "pmid:" + reference.pmid
      : null;
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!identifier) return;
    const controller = new AbortController();
    void api<{ paper: Paper }>(
      "/v1/paper?" + new URLSearchParams({ ref: identifier }),
      {
        signal: controller.signal,
      },
    )
      .then(({ paper }) => {
        if (!controller.signal.aborted) {
          setPaper(paper);
          setLookup("");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setLookup("Scholarium could not resolve this identifier.");
      });
    return () => controller.abort();
  }, [identifier]);
  return (
    <dialog
      ref={dialog}
      className="citation-dialog"
      aria-labelledby={title}
      onClose={onClose}
    >
      <header className="button-row">
        <h2 id={title}>Cited references</h2>
        <button type="button" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </header>
      {references.length > 1 && (
        <label>
          Reference
          <select
            value={selected}
            onChange={(event) => {
              const index = Number(event.target.value);
              if (
                reference?.doi !== references[index]?.doi ||
                reference?.pmid !== references[index]?.pmid
              ) {
                setPaper(null);
                setLookup("");
              }
              select(index);
            }}
          >
            {references.map((ref, index) => (
              <option key={ref.id} value={index}>
                {ref.title || `Reference ${index + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}
      {reference ? (
        <>
          <h3>
            {paper?.title ||
              reference.title ||
              "Reference supplied by the article"}
          </h3>
          <p>
            {(paper?.authors.length ? paper.authors : reference.authors).join(
              ", ",
            )}
          </p>
          <p className="muted">
            {[
              paper?.journal || reference.journal,
              reference.year,
              reference.doi,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {paper?.abstract ? (
            <p>{paper.abstract}</p>
          ) : (
            <p>{reference.original}</p>
          )}
          {identifier && !paper && (
            <p role="status" className="muted">
              {lookup || "Looking up the reference…"}
            </p>
          )}
          <div className="button-row">
            {reference.doi && (
              <a
                href={`https://doi.org/${reference.doi.split("/").map(encodeURIComponent).join("/")}`}
                target="_blank"
                rel="noreferrer"
              >
                View original ↗
              </a>
            )}
            {paper && (
              <>
                <Link
                  href={readerLink(paper)}
                  onClick={() => {
                    rememberPaper(paper);
                    dialog.current?.close();
                  }}
                >
                  Open in a Scholarium tab
                </Link>
                <button
                  type="button"
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      await savePaper(paper);
                    }, "Reference saved.")
                  }
                >
                  Save to library
                </button>
              </>
            )}
          </div>
          {action.status}
        </>
      ) : (
        <p>The article supplies no details for this reference.</p>
      )}
    </dialog>
  );
}
