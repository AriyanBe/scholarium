"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  workspaceGroups,
  type WorkspaceItem,
} from "../../../packages/shared-types/src/workspace";
import type {
  DirectoryItem,
  SearchResult,
} from "../../../packages/shared-types/src/web";
import { api } from "../lib/client";
import { commandIndex } from "../lib/workspace";
import { readerLink, rememberPaper } from "./paper-card";
import { useWorkspaceSearch } from "./workspace-search";

const actions: WorkspaceItem[] = [
  ["/workspace", "Open workspace"],
  ["/discover", "Discover publications"],
  ["/search", "Search scholarly publications"],
  ["/workspace-search", "Search saved work"],
  ["/library", "Open library"],
  ["/projects", "Open projects"],
  ["/reading", "Open reading activity"],
  ["/following", "Find authors and journals"],
  ["/notifications", "Open notifications"],
  ["/workspace-search?group=notes", "Search notes"],
  ["/workspace-search?group=datasets", "Find saved datasets"],
  ["/graph", "Explore knowledge graph"],
  ["/compare", "Compare papers"],
  ["/settings", "Open settings"],
  ["/trending", "Explore trending papers"],
  ["/news", "Read science news"],
  ["/connections", "Open connections"],
  ["/institutions", "Institutional access"],
].map(([href, title]) => ({ id: href!, href: href!, title: title! }));

export function CommandPalette({ owner }: { owner: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"workspace" | "publications" | "authors">(
    "workspace",
  );
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [provider, setProvider] = useState<{
    items: WorkspaceItem[];
    warning: string;
    loading: boolean;
  }>({ items: [], warning: "", loading: false });
  const key = "researcher:commands:" + owner;
  const privateSearch = useWorkspaceSearch(
    query,
    undefined,
    open && scope === "workspace",
  );
  const q = query.trim();
  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(value))
        setRecent(
          value
            .filter((id) => actions.some((action) => action.id === id))
            .slice(0, 5),
        );
    } catch {}
  }, [key]);
  function show() {
    if (!dialog.current || dialog.current.open) return;
    previousFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : launcher.current;
    setOpen(true);
    dialog.current.showModal();
    input.current?.focus();
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "k"
      ) {
        if (
          document.querySelector("dialog[open]:not(#workspace-command-palette)")
        )
          return;
        event.preventDefault();
        show();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (!open || scope === "workspace" || q.length < 2) {
      setProvider({ items: [], warning: "", loading: false });
      return;
    }
    const controller = new AbortController();
    setProvider({ items: [], warning: "", loading: true });
    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (scope === "publications") {
            const result = await api<SearchResult>(
              "/v1/search?" + new URLSearchParams({ q }),
              { signal: controller.signal },
            );
            if (!controller.signal.aborted)
              setProvider({
                items: result.papers
                  .slice(0, 9)
                  .map((paper) => ({
                    id: paper.id,
                    title: paper.title,
                    detail: paper.journal,
                    href: readerLink(paper),
                    paper,
                  })),
                warning: result.warnings.join(" "),
                loading: false,
              });
          } else {
            const result = await api<{ items: DirectoryItem[] }>(
              "/v1/directory?" + new URLSearchParams({ kind: "author", q }),
              { signal: controller.signal },
            );
            if (!controller.signal.aborted)
              setProvider({
                items: result.items
                  .filter((author) => /^A\d+$/.test(author.id))
                  .slice(0, 9)
                  .map((author) => ({
                    id: author.id,
                    title: author.name,
                    detail: author.detail,
                    href: "/author?" + new URLSearchParams({ id: author.id }),
                  })),
                warning: "",
                loading: false,
              });
          }
        } catch {
          if (!controller.signal.aborted)
            setProvider({
              items: [],
              warning: "The selected provider is temporarily unavailable.",
              loading: false,
            });
        }
      })();
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [scope, q, open]);
  const local = q
    ? actions
        .filter((action) =>
          action.title.toLowerCase().includes(q.toLowerCase()),
        )
        .slice(0, 6)
    : [
        ...recent.flatMap((id) => actions.filter((action) => action.id === id)),
        ...actions.filter((action) => !recent.includes(action.id)),
      ].slice(0, 7);
  const results =
    scope === "workspace"
      ? [
          ...local,
          ...workspaceGroups.flatMap((group) =>
            (privateSearch.result?.groups[group] ?? [])
              .slice(0, 2)
              .map((item) => ({
                ...item,
                detail: group + (item.detail ? " · " + item.detail : ""),
              })),
          ),
          ...(q.length >= 2
            ? [
                {
                  id: "all-results",
                  title: "See all workspace results",
                  href: "/workspace-search?" + new URLSearchParams({ q }),
                  detail: undefined,
                  paper: undefined,
                },
              ]
            : []),
        ]
      : provider.items;
  const selected = Math.min(active, Math.max(0, results.length - 1));
  function execute(item: WorkspaceItem) {
    const command = actions.some(({ id }) => id === item.id);
    if (command) {
      const next = [item.id, ...recent.filter((id) => id !== item.id)].slice(
        0,
        5,
      );
      setRecent(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {}
    }
    if (item.paper) rememberPaper(item.paper);
    dialog.current?.close();
    router.push(item.href);
  }
  return (
    <>
      <button
        type="button"
        ref={launcher}
        className="command-trigger"
        onClick={show}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
      >
        Quick search <kbd>Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        id="workspace-command-palette"
        className="command-dialog"
        aria-labelledby="command-title"
        onClose={() => {
          setOpen(false);
          setQuery("");
          setScope("workspace");
          setActive(0);
          if (previousFocus.current?.isConnected) previousFocus.current.focus();
          else launcher.current?.focus();
        }}
      >
        <div className="button-row command-title">
          <h2 id="command-title">Quick search</h2>
          <button type="button" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
        <label>
          Search within
          <select
            value={scope}
            onChange={(event) => {
              setScope(event.target.value as typeof scope);
              setActive(0);
              input.current?.focus();
            }}
          >
            <option value="workspace">My workspace and pages</option>
            <option value="publications">Public scholarly publications</option>
            <option value="authors">Public author directory</option>
          </select>
        </label>
        {scope !== "workspace" && (
          <p className="muted">
            This search sends your query to scholarly metadata providers.
          </p>
        )}
        <label>
          Search or jump to
          <input
            ref={input}
            role="combobox"
            aria-autocomplete="list"
            autoComplete="off"
            aria-expanded={open && results.length > 0}
            aria-controls="command-results"
            aria-activedescendant={
              open && results.length ? "command-option-" + selected : undefined
            }
            value={query}
            maxLength={120}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setActive(
                  commandIndex(
                    selected,
                    results.length,
                    event.key === "ArrowDown" ? 1 : -1,
                  ),
                );
              } else if (event.key === "Enter" && results[selected]) {
                event.preventDefault();
                execute(results[selected]!);
              }
            }}
          />
        </label>
        <p className="muted" role="status">
          {scope === "workspace"
            ? privateSearch.error ||
              (privateSearch.loading
                ? "Searching saved work…"
                : privateSearch.result?.unavailable.length
                  ? "Some workspace sections are unavailable."
                  : !q && recent.length
                    ? "Recent commands appear first."
                    : "")
            : provider.warning ||
              (provider.loading
                ? "Searching the provider…"
                : q.length < 2
                  ? "Enter at least two characters."
                  : "")}
        </p>
        <ul
          id="command-results"
          className="command-options"
          role="listbox"
          aria-label="Quick search results"
        >
          {results.map((item, index) => (
            <li
              key={item.id + ":" + index}
              id={"command-option-" + index}
              role="option"
              aria-selected={index === selected}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => execute(item)}
              ref={
                index === selected
                  ? (element) => {
                      if (open) element?.scrollIntoView({ block: "nearest" });
                    }
                  : undefined
              }
            >
              <span>{item.title}</span>
              {item.detail && <small className="muted">{item.detail}</small>}
            </li>
          ))}
        </ul>
        {!results.length &&
          !(scope === "workspace" ? privateSearch.loading : provider.loading) &&
          q.length >= 2 && (
            <p role="status">No matching commands or results.</p>
          )}
      </dialog>
    </>
  );
}
