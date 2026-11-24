"use client";

import { useEffect, useState } from "react";
import {
  safeExternalURL,
  type PublicationNotice,
} from "../../../packages/shared-types/src/web";
import { api } from "../lib/client";

export function PublicationNotices({
  doi,
  automatic = false,
}: {
  doi: string;
  automatic?: boolean;
}) {
  const [checking, setChecking] = useState(automatic);
  const [notices, setNotices] = useState<PublicationNotice[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!checking) return;
    const controller = new AbortController();
    void api<{ notices: PublicationNotice[] }>(
      "/v1/publication-status?" + new URLSearchParams({ doi }),
      { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) },
    )
      .then((response) => {
        if (!controller.signal.aborted) setNotices(response.notices);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [checking, doi]);
  return (
    <div className="publication-notices">
      {!checking && !notices && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setError(false);
            setChecking(true);
          }}
        >
          {error
            ? "Retry publication notice check"
            : "Check publication notices"}
        </button>
      )}
      {checking && <small role="status">Checking publication notices…</small>}
      {error && (
        <p className="muted" role="status">
          Publication notices are temporarily unavailable.
        </p>
      )}
      {notices && !notices.length && !automatic && (
        <small role="status">Crossref returned no matching notices.</small>
      )}
      {notices?.map((notice) => (
        <p
          key={notice.type + notice.noticeDOI}
          className={"notice " + (notice.type === "retraction" ? "error" : "")}
        >
          <strong className="publication-notice-label">{notice.type}</strong>
          {" · "}
          {notice.source}
          {notice.date ? " · " + notice.date : ""}{" "}
          {safeExternalURL(notice.noticeURL) && (
            <a href={notice.noticeURL} target="_blank" rel="noreferrer">
              Open notice ↗
            </a>
          )}
        </p>
      ))}
    </div>
  );
}
