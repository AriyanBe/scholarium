"use client";
import { useEffect, useState } from "react";
import { api } from "../../../../lib/client";
import type { NewsItem } from "../../../../../../packages/shared-types/src/web";
import { safeExternalURL } from "../../../../../../packages/shared-types/src/web";
import { Heading, Empty, useAction } from "../../../../components/common";
export default function Page() {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const action = useAction();
  async function load() {
    await action.run(async () => {
      const result = await api<{ items: NewsItem[]; warnings: string[] }>(
        "/v1/news",
      );
      setItems(result.items);
      setWarnings(result.warnings);
    });
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <>
      <Heading
        eyebrow="BEYOND THE ABSTRACT"
        title="Science, in the world."
        action={
          <button disabled={action.busy} onClick={() => void load()}>
            Refresh news
          </button>
        }
      >
        Official NIH and NSF news releases. Headlines link to their original
        source; news coverage is distinct from peer-reviewed research.
      </Heading>
      {action.status}
      {warnings.map((w) => (
        <p className="notice" key={w}>
          {w}
        </p>
      ))}
      {action.busy && <p className="loading">Reading the source feed…</p>}
      {items
        .filter((i) => safeExternalURL(i.url))
        .map((item) => (
          <article className="paper-row" key={item.id}>
            <div className="paper-meta">
              <span>{item.source}</span>
              <span>{item.published?.slice(0, 10) ?? "Date unavailable"}</span>
              <span className="pill">News release</span>
            </div>
            <h2>
              <a href={item.url} target="_blank" rel="noreferrer">
                {item.title} ↗
              </a>
            </h2>
            <a
              className="inline-link"
              href={item.url}
              target="_blank"
              rel="noreferrer"
            >
              Read at the original source
            </a>
          </article>
        ))}
      {!items.length && !action.busy && (
        <Empty title="No news available right now.">
          The source may be temporarily unavailable. Retry without substituting
          demonstration headlines.
        </Empty>
      )}
    </>
  );
}
