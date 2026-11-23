"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { PDFDocumentProxy, TextLayer } from "pdfjs-dist";
import {
  findPDFMatches,
  indexPDFPage,
  nextPDFMatch,
  type PDFMatch,
  type SearchPage,
} from "../lib/pdf-search";

export function PDFFind({
  doc,
  layer,
  page,
  go,
  root,
}: {
  doc: PDFDocumentProxy;
  layer: TextLayer | null;
  page: number;
  go: (page: number) => void;
  root: RefObject<HTMLElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [matches, setMatches] = useState<PDFMatch[]>([]);
  const [selection, setSelection] = useState(-1);
  const [status, setStatus] = useState("Enter text to search.");
  const input = useRef<HTMLInputElement>(null);
  const cache = useRef(new Map<number, Promise<SearchPage>>());
  const indexedSize = useRef(0);
  const active = matches[selection];
  const [rectangles, setRectangles] = useState<
    { x: number; y: number; width: number; height: number; active: boolean }[]
  >([]);

  useEffect(() => {
    const region = root.current;
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setOpen(true);
        input.current?.focus();
      }
    };
    region?.addEventListener("keydown", shortcut);
    return () => region?.removeEventListener("keydown", shortcut);
  }, [root]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    setMatches([]);
    setSelection(-1);
    if (!open || !query.trim()) {
      setStatus("Enter text to search.");
      return;
    }
    let cancelled = false;
    setStatus("Searching PDF…");
    const timer = setTimeout(() => {
      void (async () => {
        const found: PDFMatch[] = [];
        let hasText = false;
        for (let page = 1; page <= doc.numPages && !cancelled; page++) {
          let pending = cache.current.get(page);
          if (!pending) {
            if (indexedSize.current >= 16_000_000) {
              setStatus("Search index limit reached.");
              return;
            }
            pending = doc
              .getPage(page)
              .then((item) => item.getTextContent())
              .then((content) => {
                const index = indexPDFPage(
                  content.items.filter((item) => "str" in item),
                );
                indexedSize.current +=
                  index.text.length + index.spans.length * 24;
                return index;
              });
            cache.current.set(page, pending);
            const failedPage = page;
            void pending.catch(() => cache.current.delete(failedPage));
          }
          const index = await pending;
          if (cancelled) return;
          hasText ||= Boolean(index.text.trim());
          found.push(
            ...findPDFMatches(
              index,
              page,
              query,
              caseSensitive,
              10000 - found.length,
            ),
          );
          if (
            page % 8 === 0 ||
            page === doc.numPages ||
            found.length === 10000
          ) {
            setMatches([...found]);
            setStatus(
              found.length === 10000
                ? "10,000+ matches. Refine your search."
                : page < doc.numPages
                  ? `${found.length} matches so far · ${page}/${doc.numPages} pages`
                  : !hasText
                    ? "This PDF has no selectable text. Search requires OCR."
                    : `${found.length} ${found.length === 1 ? "match" : "matches"}`,
            );
            if (found.length === 10000) return;
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
      })().catch(() => {
        if (!cancelled) setStatus("PDF text search could not finish.");
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, doc, caseSensitive]);

  useEffect(() => {
    setRectangles([]);
    if (!open || !layer || !matches.length) return;
    let cancelled = false;
    void cache.current
      .get(page)
      ?.then((index) => {
        const frame = layer.textDivs
          .find((div) => div.isConnected)
          ?.closest(".pdf-page");
        if (!frame || cancelled) return;
        const box = frame.getBoundingClientRect();
        const result = matches
          .filter((match) => match.page === page)
          .slice(0, 500)
          .flatMap((match) => {
            const hits = index.spans.filter(
              (span) => span.end > match.start && span.start < match.end,
            );
            return hits.flatMap((span) => {
              const div = layer.textDivs[span.index];
              const node = div?.firstChild;
              if (!node || node.nodeType !== Node.TEXT_NODE) return [];
              const range = document.createRange();
              range.setStart(
                node,
                Math.min(
                  node.textContent!.length,
                  Math.max(0, match.start - span.start),
                ),
              );
              range.setEnd(
                node,
                Math.min(
                  node.textContent!.length,
                  match.end - span.start,
                  span.end - span.start,
                ),
              );
              return Array.from(range.getClientRects()).map((r) => ({
                x: r.left - box.left,
                y: r.top - box.top,
                width: r.width,
                height: r.height,
                active: active === match,
              }));
            });
          });
        if (!cancelled) setRectangles(result);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [layer, page, matches, open, active]);
  useEffect(() => {
    if (!active || !layer) return;
    root.current
      ?.querySelector(".pdf-search-mark.active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, rectangles, layer, root]);
  function move(step: number) {
    const index = nextPDFMatch(
      selection < 0 && step < 0 ? 0 : selection,
      matches.length,
      step,
    );
    const hit = matches[index];
    if (hit) {
      setSelection(index);
      go(hit.page);
    }
  }
  return (
    <>
      <div className="pdf-find-controls">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          Find in PDF
        </button>
        {open && (
          <div
            className="button-row"
            role="search"
            aria-label="Find text in PDF"
          >
            <input
              ref={input}
              aria-label="Search PDF text"
              type="search"
              maxLength={150}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  move(event.shiftKey ? -1 : 1);
                }
                if (event.key === "Escape") {
                  setOpen(false);
                  root.current?.focus();
                }
              }}
            />
            <label className="inline">
              <input
                type="checkbox"
                checked={caseSensitive}
                onChange={(event) => setCaseSensitive(event.target.checked)}
              />{" "}
              Match case
            </label>
            <button disabled={!matches.length} onClick={() => move(-1)}>
              Previous match
            </button>
            <button disabled={!matches.length} onClick={() => move(1)}>
              Next match
            </button>
            <span role="status">
              {active ? `Match ${selection + 1} · ` : ""}
              {status}
            </span>
          </div>
        )}
      </div>
      {open && rectangles.length > 0 && (
        <PDFSearchMarks root={root} rectangles={rectangles} />
      )}
    </>
  );
}

import { createPortal } from "react-dom";
function PDFSearchMarks({
  root,
  rectangles,
}: {
  root: RefObject<HTMLElement | null>;
  rectangles: {
    x: number;
    y: number;
    width: number;
    height: number;
    active: boolean;
  }[];
}) {
  const page = root.current?.querySelector(".pdf-page");
  return page
    ? createPortal(
        rectangles.map((r, i) => (
          <div
            key={i}
            aria-hidden="true"
            className={r.active ? "pdf-search-mark active" : "pdf-search-mark"}
            style={{ left: r.x, top: r.y, width: r.width, height: r.height }}
          />
        )),
        page,
      )
    : null;
}
