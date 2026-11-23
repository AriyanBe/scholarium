"use client";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, TextLayer } from "pdfjs-dist";
import { PDFFind } from "./pdf-find";
import type { Annotation } from "../../../packages/shared-types/src/web";
import {
  ChevronLeft,
  ChevronRight,
  Highlighter,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
export function PDFReader({
  bytes,
  annotations,
  startPage,
  startZoom,
  onHighlight,
  onProgress,
  onDocument,
}: {
  bytes: ArrayBuffer;
  annotations: Annotation[];
  startPage: number;
  startZoom: number;
  onHighlight: (
    page: number,
    text: string,
    bounds: NonNullable<Annotation["bounds"]>,
  ) => Promise<void>;
  onProgress: (page: number, fraction: number, zoom: number) => Promise<void>;
  onDocument: (fingerprint: string) => void;
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null),
    [page, setPage] = useState(Math.max(1, startPage + 1)),
    [scale, setScale] = useState(startZoom),
    [fingerprint, setFingerprint] = useState(""),
    [error, setError] = useState(""),
    [rendering, setRendering] = useState(false),
    [saving, setSaving] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    textLayer = useRef<HTMLDivElement>(null),
    container = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLElement>(null);
  const [searchLayer, setSearchLayer] = useState<TextLayer | null>(null);
  const progress = useRef(onProgress);
  progress.current = onProgress;
  const documentOpened = useRef(onDocument);
  documentOpened.current = onDocument;
  useEffect(() => {
    let disposed = false;
    let task:
      ReturnType<(typeof import("pdfjs-dist"))["getDocument"]> | undefined;
    setDoc(null);
    setError("");
    void import("pdfjs-dist")
      .then(async (pdf) => {
        if (disposed) return;
        pdf.GlobalWorkerOptions.workerSrc =
          "/vendor/pdf.worker.min.mjs?v=" + pdf.version;
        task = pdf.getDocument({
          data: new Uint8Array(bytes.slice(0)),
          isEvalSupported: false,
          enableXfa: false,
          maxImageSize: 25_000_000,
        });
        const document = await task.promise;
        if (disposed) {
          await document.destroy();
          return;
        }
        const fingerprint = document.fingerprints[0] ?? "";
        setFingerprint(fingerprint);
        documentOpened.current(fingerprint);
        setPage((p) => Math.min(p, document.numPages));
        setDoc(document);
      })
      .catch((e) => {
        if (!disposed)
          setError(e instanceof Error ? e.message : "Unable to open PDF.");
      });
    return () => {
      disposed = true;
      void task?.destroy();
    };
  }, [bytes]);
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    let render:
      | ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>
      | undefined;
    let layer:
      InstanceType<(typeof import("pdfjs-dist"))["TextLayer"]> | undefined;
    setRendering(true);
    setSearchLayer(null);
    void (async () => {
      try {
        const pdfPage = await doc.getPage(page);
        if (
          cancelled ||
          !canvas.current ||
          !textLayer.current ||
          !container.current
        )
          return;
        const viewport = pdfPage.getViewport({ scale });
        if (
          !Number.isFinite(viewport.width * viewport.height) ||
          viewport.width > 8192 ||
          viewport.height > 8192 ||
          viewport.width * viewport.height > 24_000_000
        )
          throw Error("This PDF page is too large at the selected zoom.");
        setError("");
        canvas.current.width = viewport.width;
        canvas.current.height = viewport.height;
        container.current.style.width = viewport.width + "px";
        container.current.style.height = viewport.height + "px";
        textLayer.current.replaceChildren();
        textLayer.current.style.setProperty("--scale-factor", String(scale));
        textLayer.current.style.setProperty(
          "--total-scale-factor",
          String(scale),
        );
        render = pdfPage.render({ canvas: canvas.current, viewport });
        await render.promise;
        if (cancelled) return;
        const { TextLayer } = await import("pdfjs-dist");
        const textContentSource = await pdfPage.getTextContent();
        if (cancelled || !textLayer.current) return;
        layer = new TextLayer({
          textContentSource,
          container: textLayer.current,
          viewport,
        });
        await layer.render();
        if (!cancelled) {
          setSearchLayer(layer);
          await progress.current(page - 1, page / doc.numPages, scale);
        }
      } catch (e) {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Could not render page.");
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();
    return () => {
      cancelled = true;
      render?.cancel();
      layer?.cancel();
    };
  }, [doc, page, scale]);
  async function highlight() {
    const selection = window.getSelection();
    if (
      !selection?.rangeCount ||
      !container.current ||
      !selection.toString().trim()
    )
      return setError("Select text inside the PDF first.");
    const range = selection.getRangeAt(0);
    if (!container.current.contains(range.commonAncestorContainer))
      return setError("Select text inside the current PDF page.");
    const box = container.current.getBoundingClientRect();
    const rects = Array.from(range.getClientRects()).map((r) => ({
      x: (r.left - box.left) / box.width,
      y: (r.top - box.top) / box.height,
      width: r.width / box.width,
      height: r.height / box.height,
    }));
    setSaving(true);
    try {
      await onHighlight(page - 1, selection.toString(), {
        document: fingerprint,
        quote: selection.toString(),
        rects,
      });
      selection.removeAllRanges();
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Highlight was not saved.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <section ref={root} tabIndex={0} aria-label="PDF reader">
      {doc && (
        <PDFFind
          doc={doc}
          layer={searchLayer}
          page={page}
          go={setPage}
          root={root}
        />
      )}
      <div className="pdf-controls">
        <button
          aria-label="Previous PDF page"
          disabled={!doc || page <= 1 || rendering}
          onClick={() => setPage((p) => p - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        <label className="inline">
          Page
          <input
            aria-label="PDF page"
            type="number"
            min={1}
            max={doc?.numPages ?? 1}
            value={page}
            onChange={(e) =>
              setPage(
                Math.max(
                  1,
                  Math.min(doc?.numPages ?? 1, Number(e.target.value) || 1),
                ),
              )
            }
          />
        </label>
        <span>of {doc?.numPages ?? "…"}</span>
        <button
          aria-label="Next PDF page"
          disabled={!doc || page >= doc.numPages || rendering}
          onClick={() => setPage((p) => p + 1)}
        >
          <ChevronRight size={16} />
        </button>
        <button
          aria-label="Zoom out"
          onClick={() => setScale((s) => Math.max(0.5, s - 0.15))}
        >
          <ZoomOut size={16} />
        </button>
        <button
          aria-label="Zoom in"
          onClick={() => setScale((s) => Math.min(2.5, s + 0.15))}
        >
          <ZoomIn size={16} />
        </button>
        <button
          disabled={!doc || saving || rendering}
          onClick={() => void highlight()}
        >
          <Highlighter size={15} /> Highlight selection
        </button>
      </div>
      {error && (
        <div role="alert" className="notice">
          {error}
        </div>
      )}
      {!doc && <p className="loading">Opening your PDF…</p>}
      <div className="pdf-frame">
        <div ref={container} className="pdf-page">
          <canvas ref={canvas} aria-label={"PDF page " + page} />
          <div className="pdf-text" ref={textLayer} />
          {annotations
            .filter(
              (a) =>
                a.page === page - 1 &&
                a.kind === "highlight" &&
                a.bounds?.document === fingerprint,
            )
            .flatMap((a) =>
              (a.bounds?.rects ?? []).map((r, i) => (
                <div
                  key={a.id + ":" + i}
                  className="pdf-highlight"
                  style={{
                    left: r.x * 100 + "%",
                    top: r.y * 100 + "%",
                    width: r.width * 100 + "%",
                    height: r.height * 100 + "%",
                  }}
                />
              )),
            )}
        </div>
      </div>
      <p className="reader-banner">
        PDF stays in browser memory. Reopen the same file to see synchronized
        highlights. Scanned PDFs may not have selectable text.
      </p>
    </section>
  );
}
