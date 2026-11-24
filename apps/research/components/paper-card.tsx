"use client";
import Link from "next/link";
import { ArrowUpRight, Bookmark, Check, LockOpen } from "lucide-react";
import { useState } from "react";
import type { Paper } from "../../../packages/shared-types/src/index";
import { canonicalPaperId } from "../../../packages/shared-types/src/web";
import { savePaper } from "../lib/client";
import { useAction } from "./common";
import { PublicationNotices } from "./publication-notices";
export function readerLink(paper: Paper) {
  return "/reader?ref=" + encodeURIComponent(canonicalPaperId(paper));
}
export function rememberPaper(paper: Paper) {
  try {
    sessionStorage.setItem(
      "paper:" + canonicalPaperId(paper),
      JSON.stringify(paper),
    );
  } catch {
    /* Reader can fall back to the source API. */
  }
}
export function PaperCard({
  paper,
  saved = false, compact = false,
}: {
  paper: Paper & { reasons?: string[] };
  saved?: boolean; compact?: boolean;
}) {
  const [isSaved, setSaved] = useState(saved);
  const action = useAction();
  return (
    <article className="paper-row">
      <div className="paper-meta">
        <span>{paper.journal || "Research publication"}</span>
        <span>·</span>
        <span>{paper.published ?? "Date unavailable"}</span>
        {paper.openAccess && (
          <span className="pill">
            <LockOpen size={10} /> Open access reported
          </span>
        )}
        {paper.kind === "preprint" && (
          <span className="pill">Preprint · not peer reviewed</span>
        )}
      </div>
      <h2>
        <Link href={readerLink(paper)} onClick={() => rememberPaper(paper)}>
          {paper.title}
        </Link>
      </h2>
      <p className="authors">
        {paper.authors.slice(0, 4).join(", ")}
        {paper.authors.length > 4 ? " et al." : ""}
      </p>
      <p className="abstract-preview">
        {paper.abstract ||
          "No abstract provided by the source. Open the record for publication details."}
      </p>
      {paper.retracted && (
        <p className="notice error">
          Retraction reported. Inspect the original notice before relying on
          this work.
        </p>
      )}
      {paper.doi && <PublicationNotices key={paper.doi} doi={paper.doi} />}
      {!compact && <div className="paper-actions">
        <Link href={readerLink(paper)} onClick={() => rememberPaper(paper)}>
          Read paper <ArrowUpRight size={13} />
        </Link>
        <button
          disabled={action.busy || isSaved}
          onClick={() =>
            void action.run(async () => {
              await savePaper(paper);
              setSaved(true);
            })
          }
        >
          {isSaved ? <Check size={13} /> : <Bookmark size={13} />}{" "}
          {isSaved ? "Saved" : "Save to library"}
        </button>
        <span className="muted">
          {[...new Set(paper.sources.map((s) => s.provider))].join(" · ")}
        </span>
      </div>}
      {paper.reasons?.length ? (
        <p className="reason">{paper.reasons.join(" · ")}</p>
      ) : null}
      {action.status}
    </article>
  );
}
