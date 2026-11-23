"use client";

import { useEffect, useState } from "react";
import {
  safeExternalURL,
  type PaperResource,
} from "../../../packages/shared-types/src/web";
import { api } from "../lib/client";

type Result = { resources: PaperResource[]; warnings: string[] };

export function PaperResources({ doi }: { doi: string }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open || result) return;
    const controller = new AbortController();
    void api<Result>("/v1/paper-resources?" + new URLSearchParams({ doi }), {
      signal: controller.signal,
    })
      .then((response) => {
        if (!controller.signal.aborted) setResult(response);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [open, doi, result, attempt]);
  return (
    <details
      className="form-section"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Related research resources</summary>
      {error ? (
        <p role="alert">
          Unable to check related resources.{" "}
          <button
            type="button"
            onClick={() => {
              setError(false);
              setAttempt(attempt + 1);
            }}
          >
            Retry
          </button>
        </p>
      ) : !result ? (
        open && <p role="status">Checking Crossref and DataCite…</p>
      ) : (
        <>
          {result.warnings.map((warning) => (
            <p className="muted" key={warning} role="status">
              {warning}
            </p>
          ))}
          {result.resources.length === 0 && (
            <p className="muted">
              No matching resource relationships were found in the available
              metadata.
            </p>
          )}
          <ul>
            {result.resources.map((resource) => {
              const url = safeExternalURL(resource.url);
              if (!url) return null;
              return (
                <li className="annotation" key={resource.identifier}>
                  <strong>{resource.type}</strong>{" "}
                  <a href={url} target="_blank" rel="noreferrer">
                    {resource.title} ↗
                  </a>
                  <p className="muted">
                    {[
                      resource.provider,
                      resource.repository,
                      resource.relationship,
                      resource.license,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {resource.identifier !== resource.title && (
                    <small>{resource.identifier}</small>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </details>
  );
}
