"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  emptyTabs,
  paperHref,
  updateTabs,
  type PaperTab,
} from "../lib/reader-tabs";

export function PaperTabs({ owner }: { owner: string }) {
  const key = "researcher:tabs:" + owner;
  const router = useRouter();
  const query = useSearchParams();
  const active = usePathname() === "/reader" ? query.get("ref") : null;
  const [state, setState] = useState(emptyTabs);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? "null");
      const valid = (items: unknown) =>
        Array.isArray(items)
          ? items
              .filter(
                (item): item is PaperTab =>
                  item &&
                  typeof item.ref === "string" &&
                  item.ref.length <= 600 &&
                  typeof item.title === "string",
              )
              .slice(0, 12)
          : [];
      if (stored)
        setState({ open: valid(stored.open), closed: valid(stored.closed) });
    } catch {
      /* storage may be disabled */
    }
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* storage may be disabled */
    }
  }, [key, ready, state]);
  useEffect(() => {
    if (active && active.length <= 600)
      setState((previous) =>
        updateTabs(previous, { ref: active, title: "" }, "open"),
      );
  }, [active, ready]);
  useEffect(() => {
    const title = (event: Event) => {
      const detail = (event as CustomEvent<PaperTab>).detail;
      setState((previous) => updateTabs(previous, detail, "open"));
    };
    window.addEventListener("researcher:paper-title", title);
    return () => window.removeEventListener("researcher:paper-title", title);
  }, []);
  const { open, closed } = state;
  function close(index: number) {
    const tab = open[index];
    if (!tab) return;
    setState((previous) => updateTabs(previous, tab, "close"));
    if (active === tab.ref) {
      const adjacent = open[index + 1] ?? open[index - 1];
      router.replace(adjacent ? paperHref(adjacent.ref) : "/reading");
      if (adjacent)
        document.getElementById("paper-tab-" + adjacent.ref)?.focus();
    }
  }
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        !event.altKey ||
        !event.shiftKey ||
        !["ArrowLeft", "ArrowRight"].includes(event.key) ||
        !open.length
      )
        return;
      event.preventDefault();
      const index = open.findIndex((tab) => tab.ref === active);
      const step = event.key === "ArrowLeft" ? -1 : 1;
      const tab =
        open[index < 0 ? 0 : (index + step + open.length) % open.length];
      if (tab) router.push(paperHref(tab.ref));
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [active, open, router]);
  if (!open.length && !closed.length) return null;
  return (
    <div className="paper-tabs">
      <div className="paper-tab-list" role="tablist" aria-label="Open papers">
        {open.map((tab, index) => (
          <div key={tab.ref} role="presentation" className="paper-tab">
            <button
              role="tab"
              id={"paper-tab-" + tab.ref}
              aria-controls="reader-panel"
              aria-selected={tab.ref === active}
              tabIndex={tab.ref === active || (!active && index === 0) ? 0 : -1}
              title={tab.title || tab.ref}
              onClick={() => router.push(paperHref(tab.ref))}
              onKeyDown={(event) => {
                if (event.key === "Delete") {
                  event.preventDefault();
                  close(index);
                  return;
                }
                const next =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? open.length - 1
                      : event.key === "ArrowLeft"
                        ? (index + open.length - 1) % open.length
                        : event.key === "ArrowRight"
                          ? (index + 1) % open.length
                          : -1;
                const target = open[next];
                if (target) {
                  event.preventDefault();
                  document.getElementById("paper-tab-" + target.ref)?.focus();
                  router.push(paperHref(target.ref));
                }
              }}
            >
              {tab.title || tab.ref}
            </button>
            <button
              type="button"
              className="close-paper-tab"
              aria-label={`Close ${tab.title || tab.ref}`}
              onClick={() => close(index)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      {closed.length > 0 && (
        <button
          className="quiet"
          onClick={() => {
            const tab = closed[0];
            if (!tab) return;
            setState((previous) => updateTabs(previous, tab, "open"));
            router.push(paperHref(tab.ref));
          }}
        >
          Reopen last closed
        </button>
      )}
    </div>
  );
}
