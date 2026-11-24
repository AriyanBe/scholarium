"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Bookmark, Download, Highlighter, ArrowUpRight } from "lucide-react";
import {
  paperSchema,
  citation,
  type Paper,
} from "../../../packages/shared-types/src/index";
import {
  canonicalPaperId,
  safeExternalURL,
  type Annotation,
  type ArticleReference,
  type Collection,
  type FullText,
  type ReadingProgress,
  type SavedPaper,
} from "../../../packages/shared-types/src/web";
import {
  api,
  allRows,
  database,
  download,
  pdfBytes,
  savedPaper,
  savePaper,
} from "../lib/client";
import { useAction, Empty } from "./common";
import { PDFReader } from "./pdf-reader";
import { useUser } from "./session";
import { CitationDetails, CitationMarker } from "./article-citations";
import { NotePreview, ReaderNote } from "./reader-note";
import { PaperResources } from "./paper-resources";
import { PublicationNotices } from "./publication-notices";
import { ProjectShare } from "./project-share";
import { MaterialPreview } from "./article-material";
import { flushReading, queueReading } from "../lib/reading-session";
import {
  loadReaderPDF,
  readLocalPDF,
  cachedReaderPDF,
  rememberReaderPDF,
  type ReaderPDF,
} from "../lib/pdf-loading";
export function Reader() {
  const params = useSearchParams();
  const reference = params.get("ref");
  const annotation = params.get("annotation");
  return (
    <section
      id="reader-panel"
      role={reference ? "tabpanel" : undefined}
      aria-labelledby={reference ? "paper-tab-" + reference : undefined}
    >
      <PaperReader key={reference} reference={reference} annotation={annotation} />
    </section>
  );
}

function PaperReader({ reference, annotation }: { reference: string | null; annotation: string | null }) {
  const owner = useUser().id;
  const [paper, setPaper] = useState<Paper | null>(null),
    [saved, setSaved] = useState<SavedPaper | null>(null),
    [full, setFull] = useState<FullText | null>(null),
    [mode, setMode] = useState<"abstract" | "full" | "pdf">("abstract"),
    [annotations, setAnnotations] = useState<Annotation[]>([]),
    [progress, setProgress] = useState<ReadingProgress | null>(null),
    [routes, setRoutes] = useState<
      { url: string; kind: string; license: string | null }[]
    >([]),
    [accessWarnings, setAccessWarnings] = useState<string[]>([]),
    [collections, setCollections] = useState<Collection[]>([]),
    [collection, setCollection] = useState(""),
    [zoteroCollections, setZoteroCollections] = useState<
      { key: string; data: { name: string } }[]
    >([]),
    [zoteroMenuOpen, setZoteroMenuOpen] = useState(false),
    [pdf, setPDF] = useState<ReaderPDF | null>(null),
    [pdfError, setPDFError] = useState(""),
    [importing, setImporting] = useState(false),
    [loading, setLoading] = useState(true),
    [quote, setQuote] = useState("");
  const action = useAction(),
    text = useRef<HTMLDivElement>(null);
  const cancelPDF = useRef<(() => void) | null>(null);
  const focusedAnnotation = useRef<string | null>(null);
  const manualImport = useRef(0);
  const initialScroll = useRef<number | null>(null);
  const [syncError, setSyncError] = useState(false);
  const [citations, openCitations] = useState<ArticleReference[] | null>(null);
  const [sectionAnchor, anchorSection] = useState<number | null>(null);
  const [pdfAnchor, setPDFAnchor] = useState<{
    bytes: ArrayBuffer;
    fingerprint: string;
  } | null>(null);
  const [readerLayout, setReaderLayout] = useState({
    width: 290,
    collapsed: false,
  });
  useEffect(() => {
    if (annotation && annotations.some(({ id }) => id === annotation))
      setReaderLayout((previous) => ({ ...previous, collapsed: false }));
    else focusedAnnotation.current = null;
  }, [annotation, annotations]);
  useEffect(() => {
    if (!annotation || readerLayout.collapsed || focusedAnnotation.current === annotation) return;
    const target = document.getElementById("reader-annotation-" + annotation);
    if (target) {
      focusedAnnotation.current = annotation;
      target.focus();
    }
  }, [annotation, annotations, readerLayout.collapsed]);
  useEffect(() => {
    const key = "researcher:reader-layout:" + owner;
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? "null");
      if (
        stored &&
        typeof stored.collapsed === "boolean" &&
        Number.isInteger(stored.width) &&
        stored.width >= 260 &&
        stored.width <= 460
      )
        setReaderLayout({ width: stored.width, collapsed: stored.collapsed });
    } catch {
      // Reading continues with the default layout when storage is unavailable.
    }
  }, [owner]);
  function updateLayout(next: typeof readerLayout) {
    setReaderLayout(next);
    try {
      localStorage.setItem(
        "researcher:reader-layout:" + owner,
        JSON.stringify(next),
      );
    } catch {
      // Layout still applies to the current reader.
    }
  }
  const paperId = paper && canonicalPaperId(paper);
  useEffect(() => {
    if (!paperId) return;
    const flush = () =>
      void flushReading(owner, paperId, () => setSyncError(true));
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      void flushReading(owner, paperId, () => {});
    };
  }, [owner, paperId]);
  useEffect(() => {
    if (
      mode !== "full" ||
      loading ||
      !paperId ||
      !text.current ||
      !full?.available
    )
      return;
    const content = text.current;
    const range = () => Math.max(1, content.offsetHeight - window.innerHeight);
    const start = () => content.getBoundingClientRect().top + window.scrollY;
    if (initialScroll.current !== null) {
      if (initialScroll.current > 0)
        window.scrollTo({
          top: start() + initialScroll.current * range(),
          behavior: "instant",
        });
      initialScroll.current = null;
    }
    const saveScroll = () => {
      if (window.scrollY < start()) return;
      const value = Math.min(
        1,
        Math.max(0, (window.scrollY - start()) / range()),
      );
      queueReading(owner, paperId, { full_scroll: value }, () =>
        setSyncError(true),
      );
      setProgress((state) => state && { ...state, full_scroll: value });
    };
    window.addEventListener("scroll", saveScroll, { passive: true });
    return () => window.removeEventListener("scroll", saveScroll);
  }, [full, mode, loading, owner, paperId]);
  const doi = paper?.doi;
  useEffect(() => {
    if (mode !== "pdf" || !paperId || pdf || pdfError || importing) return;
    const key = owner + ":" + paperId;
    const cached = cachedReaderPDF(key);
    if (cached) {
      setPDF(cached);
      return;
    }
    if (!doi) return;
    const cancel = loadReaderPDF(
      (signal) => pdfBytes(doi, signal),
      (result) => {
        rememberReaderPDF(key, result);
        setPDF(result);
      },
      (error) =>
        setPDFError(
          error instanceof Error
            ? error.message
            : "The PDF could not be retrieved.",
        ),
    );
    cancelPDF.current = cancel;
    return () => {
      cancel();
      cancelPDF.current = null;
    };
  }, [mode, doi, pdf, pdfError, importing, owner, paperId]);
  useEffect(
    () => () => {
      manualImport.current++;
    },
    [],
  );
  function saveToZotero(collectionKey: string) {
    void action.run(async () => {
      if (!paper) return;

      const result = await api<{ duplicate?: boolean }>("/v1/zotero/items", {
        method: "POST",
        body: JSON.stringify({
          paper,
          writeToken: crypto.randomUUID().replaceAll("-", ""),
          ...(collectionKey ? { collectionKey } : {}),
        }),
      });

      action.setMessage(
        result.duplicate
          ? "This DOI is already in Zotero."
          : "Reference saved to Zotero.",
      );
    });
  }

  // Load Zotero collections
  useEffect(() => {
    let active = true;

    void api<{ key: string; data: { name: string } }[]>(
      "/v1/zotero/collections",
    )
      .then((collections) => {
        if (active) setZoteroCollections(collections);
      })
      .catch(() => {
        // Zotero may not be connected.
      });

    return () => {
      active = false;
    };
  }, []);

  // Existing reader initialization
  useEffect(() => {
    let active = true;
    setLoading(true);
    setPaper(null);
    setFull(null);
    setMode("abstract");
    setAnnotations([]);
    void action
      .run(async () => {
        if (!reference) throw Error("Open a paper from Search or Library.");
        let p: Paper | undefined;
        const cached = sessionStorage.getItem("paper:" + reference);
        if (cached) {
          try {
            const parsed = paperSchema.safeParse(JSON.parse(cached));
            if (parsed.success) p = parsed.data;
          } catch {
            sessionStorage.removeItem("paper:" + reference);
          }
        }
        if (!p) {
          const { data, error } = await database()
            .from("saved_papers")
            .select("metadata")
            .eq("paper_id", reference)
            .maybeSingle();
          if (error) throw error;
          p = data
            ? paperSchema.parse(data.metadata)
            : (
                await api<{ paper: Paper }>(
                  "/v1/paper?" + new URLSearchParams({ ref: reference }),
                )
              ).paper;
        }
        if (!active) return;
        const id = canonicalPaperId(p);
        await flushReading(owner, id, () => {});
        const [row, notes, groups, state, prefs] = await Promise.all([
          savedPaper(p),
          allRows<Annotation>("annotations", { column: "paper_id", value: id }),
          allRows<Collection>("collections"),
          database()
            .from("reading_progress")
            .select(
              "paper_id,page,fraction,mode,pdf_zoom,full_scroll,completed,last_opened_at,updated_at",
            )
            .eq("paper_id", id)
            .maybeSingle(),
          database()
            .from("user_preferences")
            .select("history_enabled")
            .eq("user_id", owner)
            .maybeSingle(),
        ]);
        const restored = state.data as ReadingProgress | null;
        if (!active) return;
        setPaper(p);
        if (reference)
          window.dispatchEvent(
            new CustomEvent("scholarium:paper-title", {
              detail: { ref: reference, title: p.title },
            }),
          );
        setRoutes(p.access);
        if (p.doi && !p.abstract) {
          const original = p;
          void api<{paper: Paper}>("/v1/paper?" + new URLSearchParams({ref: p.doi})).then(({paper: enriched}) => {
            if (active && enriched.doi === original.doi) setPaper({...original, abstract: enriched.abstract, kind: enriched.kind});
          }).catch(() => {});
        }
        if (active) {
          setSaved(row);
          setAnnotations(notes);
          setCollections(groups);
          setProgress(restored);
          if (prefs.data?.history_enabled || restored)
            queueReading(owner, id, { paper: p, opened: true }, () =>
              setSyncError(true),
            );
          if (restored?.mode === "pdf") setMode("pdf");
          if (restored?.mode === "full" && p.doi) {
            initialScroll.current = restored.full_scroll ?? 0;
            setMode("full");
          }
        }
        if (p.doi) {
          void api<{
            routes: typeof routes;
            warnings: string[];
            closedAccessSource?: string;
          }>("/v1/access?" + new URLSearchParams({ doi: p.doi }))
            .then((access) => {
              if (!active) return;
              setRoutes(access.routes);
              setAccessWarnings(access.closedAccessSource ? [access.closedAccessSource + " lists this publication as closed access. Check your library or publisher access.", ...access.warnings] : access.warnings);
            })
            .catch(() => {
              if (active)
                setAccessWarnings([
                  "Additional source links are temporarily unavailable.",
                ]);
            });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reference, owner]);
  async function addAnnotation(
    kind: Annotation["kind"],
    value: string,
    page = 0,
    bounds: Annotation["bounds"] = null,
  ) {
    if (!paper) return;
    const { data, error } = await database()
      .from("annotations")
      .insert({
        paper_id: canonicalPaperId(paper),
        page,
        kind,
        text: value,
        bounds,
      })
      .select()
      .single();
    if (error) throw error;
    setAnnotations((items) => [...items, data]);
  }
  function updateProgress(patch: Partial<ReadingProgress>) {
    if (!paper || !paperId) return;
    queueReading(owner, paperId, { paper, ...patch }, () => setSyncError(true));
    setProgress((state) => ({
      paper_id: paperId,
      page: 0,
      fraction: 0,
      ...state,
      ...patch,
    }));
  }
  function switchMode(next: "abstract" | "full" | "pdf") {
    setMode(next);
    updateProgress({ mode: next });
  }
  async function saveProgress(page: number, fraction: number, zoom: number) {
    updateProgress({ page, fraction, pdf_zoom: zoom });
  }
  function selectedQuote() {
    const s = window.getSelection();
    if (
      s?.rangeCount &&
      text.current?.contains(s.getRangeAt(0).commonAncestorContainer)
    )
      setQuote(s.toString().trim());
  }
  const [fullError, setFullError] = useState("");
  const [retryFull, setRetryFull] = useState(0);
  useEffect(() => {
    if (mode !== "full" || !doi || full) return;
    const controller = new AbortController();
    setFullError("");
    void api<FullText>("/v1/fulltext?" + new URLSearchParams({doi}), {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(40000)]),
    }).then(article => {
      if (!controller.signal.aborted) setFull(article);
    }).catch(() => {
      if (!controller.signal.aborted) setFullError("The repositories could not be reached. Try again or use the source links below.");
    });
    return () => controller.abort();
  }, [doi, mode, full, retryFull]);
  async function importPDF(file: File) {
    const attempt = ++manualImport.current;
    cancelPDF.current?.();
    setImporting(true);
    try {
      const local = await readLocalPDF(file);
      if (attempt !== manualImport.current) return;
      if (paperId) rememberReaderPDF(owner + ":" + paperId, local);
      setPDF(local);
      setPDFError("");
    } catch (error) {
      if (attempt === manualImport.current)
        setPDFError(
          error instanceof Error ? error.message : "Unable to import PDF.",
        );
    } finally {
      if (attempt === manualImport.current) setImporting(false);
    }
  }
  if (loading)
    return (
      <p className="loading" role="status">
        Opening your paper…
      </p>
    );
  if (!paper)
    return (
      <>
        {action.status}
        <Empty title="No paper selected.">
          <Link href="/search">Search the literature</Link>
        </Empty>
      </>
    );
  const sourceId = mode === "full" ? (full?.pmcid ?? "full") : "abstract";
  function highlighted(content: string, start = 0, end = content.length) {
    const quotes = annotations
      .filter((a) => a.kind === "highlight" && a.bounds?.document === sourceId)
      .map((a) => a.bounds?.quote)
      .filter((q): q is string => !!q);
    const matches = quotes
      .flatMap((q) => {
        const at = content.indexOf(q);
        return at >= 0 ? [{ start: at, end: at + q.length }] : [];
      })
      .map((match) => ({
        start: Math.max(start, match.start),
        end: Math.min(end, match.end),
      }))
      .filter((match) => match.start < match.end)
      .sort((a, b) => a.start - b.start);
    const pieces: React.ReactNode[] = [];
    let offset = start;
    for (const m of matches) {
      if (m.start < offset) continue;
      pieces.push(
        content.slice(offset, m.start),
        <mark key={m.start}>{content.slice(m.start, m.end)}</mark>,
      );
      offset = m.end;
    }
    pieces.push(content.slice(offset, end));
    return pieces;
  }
  const referenceById = new Map(full?.references?.map((ref) => [ref.id, ref]));
  const materials = full?.materials ?? [];
  return (
    <>
      {citations && (
        <CitationDetails
          references={citations}
          onClose={() => openCitations(null)}
        />
      )}
      <Link className="text-button" href="/search">
        ← Back to search
      </Link>
      <div className="paper-meta">
        <span>{paper.journal}</span>
        <span>{paper.published ?? "Date unavailable"}</span>
        <span>
          {paper.kind === "preprint"
            ? "Preprint · not peer reviewed"
            : paper.kind}
        </span>
      </div>
      <h1>{paper.title}</h1>
      <nav className="button-row research-tools" aria-label="Research tools">
        <Link
          href={
            "/graph?" + new URLSearchParams({ ref: canonicalPaperId(paper) })
          }
        >
          Explore connections
        </Link>
        <Link
          href={
            "/compare?" + new URLSearchParams({ ref: canonicalPaperId(paper) })
          }
        >
          Compare this paper
        </Link>
      </nav>
      <p className="muted">{paper.authors.join(", ")}</p>
      {paper.doi && <p className="eyebrow">DOI: {paper.doi}</p>}
      {paper.doi && (
        <PublicationNotices key={paper.doi} doi={paper.doi} automatic />
      )}
      {paper.retracted && (
        <div className="notice error">
          Retraction reported. Check the original notice before relying on this
          work.
        </div>
      )}
      <div className="reader-toolbar">
        <button
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              setSaved(await savePaper(paper));
            }, "Saved to your library.")
          }
        >
          <Bookmark size={15} />
          {saved ? "In your library" : "Save paper"}
        </button>
        <button
          onClick={() => download("reference.ris", citation(paper, "ris"))}
        >
          <Download size={15} /> RIS
        </button>
        <button
          onClick={() => download("reference.bib", citation(paper, "bibtex"))}
        >
          BibTeX
        </button>
        <div className="zotero-dropdown">
          <button
            type="button"
            className="zotero-trigger"
            aria-expanded={zoteroMenuOpen}
            aria-haspopup="true"
            onClick={() => setZoteroMenuOpen(!zoteroMenuOpen)}
          >
            Save to Zotero
            <span>⌄</span>
          </button>

          {zoteroMenuOpen && (
            <div className="zotero-dropdown-menu">
              <button
                type="button"
                disabled={action.busy}
                onClick={() => {
                  setZoteroMenuOpen(false);
                  saveToZotero("");
                }}
              >
                My Library
              </button>

              {zoteroCollections.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  disabled={action.busy}
                  onClick={() => {
                    setZoteroMenuOpen(false);
                    saveToZotero(c.key);
                  }}
                >
                  {c.data.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <Link
          className="primary"
          href={
            "/connections?share=" + encodeURIComponent(canonicalPaperId(paper))
          }
          onClick={() =>
            sessionStorage.setItem(
              "paper:" + canonicalPaperId(paper),
              JSON.stringify(paper),
            )
          }
        >
          Share privately
        </Link>
      </div>
      {action.status}
      <div className="tabs">
        <button
          aria-pressed={mode === "abstract"}
          onClick={() => switchMode("abstract")}
        >
          Abstract
        </button>
        <button
          aria-pressed={mode === "full"}
          disabled={!paper.doi}
          onClick={() => {initialScroll.current = progress?.full_scroll ?? 0; switchMode("full");}}
        >
          Open-access full text
        </button>
        <button aria-pressed={mode === "pdf"} onClick={() => switchMode("pdf")}>
          PDF reader
        </button>
      </div>
      {syncError && (
        <p role="status" className="notice">
          Reading progress could not be synced.
        </p>
      )}
      <div className="button-row reader-workspace-controls">
        <button
          type="button"
          aria-controls="reader-workspace-sidebar"
          aria-expanded={!readerLayout.collapsed}
          onClick={() =>
            updateLayout({
              ...readerLayout,
              collapsed: !readerLayout.collapsed,
            })
          }
        >
          {readerLayout.collapsed
            ? "Show notes & outline"
            : "Hide notes & outline"}
        </button>
        {!readerLayout.collapsed && (
          <label className="reader-sidebar-width">
            Sidebar width
            <input
              type="range"
              min={260}
              max={460}
              step={10}
              value={readerLayout.width}
              onChange={(event) =>
                updateLayout({
                  ...readerLayout,
                  width: event.target.valueAsNumber,
                })
              }
            />
          </label>
        )}
      </div>
      <div
        className={`reader-layout${readerLayout.collapsed ? " reader-layout-focused" : ""}`}
        style={
          {
            "--reader-sidebar-width": readerLayout.width + "px",
          } as React.CSSProperties
        }
      >
        <section>
          {mode === "pdf" ? (
            <>
              {importing || (!pdf && doi && !pdfError) ? (
                <p className="loading" role="status">
                  {importing
                    ? "Opening your PDF…"
                    : "Looking for an accessible PDF…"}
                </p>
              ) : null}
              {!pdf && !doi && !pdfError && (
                <p className="notice">
                  Automatic retrieval needs a DOI. You can import a PDF below.
                </p>
              )}
              {pdfError && (
                <div className="notice" role="status">
                  <p>{pdfError}</p>
                  {doi && !pdf && (
                    <button onClick={() => setPDFError("")}>
                      Retry automatic retrieval
                    </button>
                  )}
                </div>
              )}
              {pdf && (
                <>
                  <p className="reader-banner">
                    {pdf.source
                      ? [
                          "PDF provided by " + pdf.source.source,
                          pdf.source.version === "publishedVersion"
                            ? "Version of record"
                            : pdf.source.version === "acceptedVersion"
                              ? "Accepted manuscript"
                              : pdf.source.version === "submittedVersion"
                                ? "Submitted manuscript"
                                : pdf.source.version,
                          pdf.source.license &&
                            "Reported license: " + pdf.source.license,
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : "PDF imported from your device"}
                  </p>
                  <PDFReader
                    bytes={pdf.bytes}
                    annotations={annotations}
                    startPage={progress?.page ?? 0}
                    startZoom={progress?.pdf_zoom ?? 1.15}
                    onHighlight={(page, quote, bounds) =>
                      addAnnotation("highlight", quote, page, bounds)
                    }
                    onProgress={saveProgress}
                    onDocument={(fingerprint) =>
                      setPDFAnchor({ bytes: pdf.bytes, fingerprint })
                    }
                  />
                  <button
                    type="button"
                    disabled={progress?.completed || action.busy}
                    onClick={() =>
                      void action.run(async () => {
                        if (saved)
                          setSaved(
                            await savePaper(paper, saved, {
                              status: "finished",
                            }),
                          );
                        updateProgress({ completed: true });
                      }, "Marked as read.")
                    }
                  >
                    {progress?.completed
                      ? "Marked as read"
                      : "Mark PDF as read"}
                  </button>
                </>
              )}
              <div className="panel">
                <label>
                  Import a PDF you are authorized to retain
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (file) void importPDF(file);
                    }}
                  />
                </label>
                <p>
                  Imported PDFs stay on this device. Your highlights and page
                  progress are private and synchronized.
                </p>
              </div>
            </>
          ) : mode === "full" && !full?.available ? (
            <div className="notice" role="status">
              {fullError || full?.reason || "Looking for open-access full text…"}
              {(fullError || full) && <button onClick={() => {setFull(null); setRetryFull(n => n+1);}}>Retry full text</button>}
            </div>
          ) : (
            <>
              <div className="reader-toolbar">
                <button
                  disabled={!quote || action.busy}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    void action.run(async () => {
                      await addAnnotation("highlight", quote, 0, {
                        document: sourceId,
                        quote,
                      });
                      setQuote("");
                    }, "Highlight saved.")
                  }
                >
                  <Highlighter size={15} /> Highlight selected text
                </button>
                <button
                  onClick={() =>
                    void action.run(async () => {
                      if (saved)
                        setSaved(
                          await savePaper(paper, saved, { status: "finished" }),
                        );
                      updateProgress({ completed: true });
                    }, "Marked as read.")
                  }
                  disabled={action.busy}
                >
                  Mark as read
                </button>
              </div>
              <div
                ref={text}
                className="reader-text"
                onMouseUp={selectedQuote}
                onKeyUp={selectedQuote}
              >
                {mode === "abstract" ? (
                  <>
                    <h2>Abstract</h2>
                    <p>
                      {highlighted(
                        paper.abstract ||
                          "The source did not provide an abstract.",
                      )}
                    </p>
                    <p className="reader-banner">
                      This is the available abstract, not the full paper.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="reader-banner">
                      Open-access article text · {full?.source?.startsWith("https://pmc.ncbi.nlm.nih.gov/") ? "PubMed Central" : "Europe PMC"} · {full?.license}.
                      See the source article for equations and original
                      materials.
                    </p>
                    {full?.sections.map((s, i) => (
                      <section key={i} aria-labelledby={`article-section-${i}`}>
                        <h2 id={`article-section-${i}`} tabIndex={-1}>
                          {s.heading}
                        </h2>
                        {s.paragraphs.map((p, j) => {
                          const nodes: React.ReactNode[] = [];
                          let offset = 0;
                          for (const marker of s.citations?.filter(
                            (item) => item.paragraph === j,
                          ) ?? []) {
                            const refs = marker.refs.flatMap((id) => {
                              const ref = referenceById.get(id);
                              return ref ? [ref] : [];
                            });
                            nodes.push(
                              ...highlighted(p, offset, marker.start),
                              <CitationMarker
                                key={marker.start}
                                label={p.slice(marker.start, marker.end)}
                                references={refs}
                                onOpen={() => openCitations(refs)}
                              />,
                            );
                            offset = marker.end;
                          }
                          return (
                            <p key={j}>
                              {nodes}
                              {highlighted(p, offset)}
                            </p>
                          );
                        })}
                        {materials.map(
                          (item, index) =>
                            item.section === i && (
                              <MaterialPreview
                                key={index}
                                item={item}
                                index={index}
                              />
                            ),
                        )}
                      </section>
                    ))}
                    {materials.map(
                      (item, index) =>
                        item.section === null && (
                          <MaterialPreview
                            key={index}
                            item={item}
                            index={index}
                          />
                        ),
                    )}
                    {safeExternalURL(full?.source) && (
                      <a href={full!.source} target="_blank" rel="noreferrer">
                        Original article with figures and tables ↗
                      </a>
                    )}
                  </>
                )}
              </div>
            </>
          )}
          {paper.doi && <PaperResources key={paper.doi} doi={paper.doi} />}
          <section className="form-section">
            <h2>Original sources & access</h2>
            {accessWarnings.length > 0 && (
              <p className="muted">{accessWarnings.join(" ")}</p>
            )}
            <p className="muted">
              Access depends on the destination and your permissions.
              Institutional access opens the approved library route.
            </p>
            <div className="button-row">
              {Array.from(
                new Map(
                  [
                    ...routes,
                    ...paper.sources.map((s) => ({
                      url: s.url,
                      kind: s.provider,
                      license: null,
                    })),
                  ].map((r) => [r.url, r]),
                ).values(),
              )
                .filter((r) => safeExternalURL(r.url))
                .slice(0, 12)
                .map((r) => (
                  <a
                    className="inline-link"
                    key={r.url}
                    href={r.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {r.kind === "open-access-pdf" ? "PDF candidate" : r.kind}{" "}
                    <ArrowUpRight size={12} />
                  </a>
                ))}
              <Link href="/institutions" className="inline-link">
                Institutional access
              </Link>
            </div>
            <p>
              <small>
                Licensed publishers may require their own browser reader.
                Scholarium does not bypass paywalls or embedding restrictions.
              </small>
            </p>
            <a
              className="inline-link"
              href="https://www.ncbi.nlm.nih.gov/About/disclaimer.html"
              target="_blank"
              rel="noreferrer"
            >
              NCBI disclaimer and copyright
            </a>
          </section>
        </section>
        <aside
          className="reader-aside"
          id="reader-workspace-sidebar"
          hidden={readerLayout.collapsed}
        >
          {mode === "full" && full?.available && (
            <details className="document-outline">
              <summary>Document outline & materials</summary>
              <ol>
                {full.sections.map((section, index) => (
                  <li key={index}>
                    <a
                      href={`#article-section-${index}`}
                      onClick={() => anchorSection(index)}
                    >
                      {section.heading}
                    </a>
                  </li>
                ))}
              </ol>
              {materials.length ? (
                <ul>
                  {materials.map((item, index) => (
                    <li key={index}>
                      <strong>{item.label}</strong>
                      {item.caption && <p>{item.caption}</p>}
                      <div className="button-row">
                        <a
                          href={`#article-material-${index}`}
                          onClick={() => anchorSection(item.section)}
                        >
                          Go to material
                        </a>
                        {safeExternalURL(item.url) && (
                          <a href={item.url!} target="_blank" rel="noreferrer">
                            Original resource ↗
                          </a>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">
                  The structured article supplies no figure, table, or
                  supplementary metadata.
                </p>
              )}
            </details>
          )}
          <p className="eyebrow">YOUR MARGINS</p>
          <h2>Notes & highlights</h2>
          {progress && (
            <p className="muted">
              <small>
                {mode === "pdf" && !pdf
                  ? "Saved PDF progress is available when the document opens."
                  : `Reading progress: ${Math.round(progress.fraction * 100)}%`}
              </small>
            </p>
          )}
          {paperId && (
            <ReaderNote
              owner={owner}
              paperId={paperId}
              location={
                mode === "pdf"
                  ? `PDF page ${(progress?.page ?? 0) + 1}`
                  : mode === "full"
                    ? sectionAnchor === null
                      ? "Full text"
                      : (full?.sections[sectionAnchor]?.heading ?? "Full text")
                    : "Abstract"
              }
              save={(value) =>
                addAnnotation(
                  "note",
                  value,
                  mode === "pdf" ? (progress?.page ?? 0) : 0,
                  {
                    document:
                      mode === "pdf"
                        ? pdfAnchor && pdfAnchor.bytes === pdf?.bytes
                          ? pdfAnchor.fingerprint || undefined
                          : undefined
                        : sourceId,
                    ...(mode === "full" && sectionAnchor !== null
                      ? { section: sectionAnchor }
                      : {}),
                  },
                )
              }
            />
          )}
          {annotations.map((a) => (
            <div key={a.id} className="annotation" id={"reader-annotation-" + a.id} tabIndex={-1}>
              {a.kind === "highlight" ? (
                <blockquote>{a.text}</blockquote>
              ) : a.kind === "note" ? (
                <NotePreview source={a.text} />
              ) : (
                <p>{a.text}</p>
              )}
              <small>
                {a.kind}{" "}
                {typeof a.bounds?.section === "number" &&
                a.bounds.document === full?.pmcid &&
                mode === "full" ? (
                  <a href={`#article-section-${a.bounds.section}`}>
                    · {full?.sections[a.bounds.section]?.heading ?? "Section"}
                  </a>
                ) : a.bounds?.document === "abstract" ? (
                  "· Abstract"
                ) : (
                  `· page ${a.page + 1}`
                )}
              </small>
              {a.kind === "highlight" &&
                a.text.length <= 500 &&
                a.bounds?.document && (
                  <ProjectShare id={a.id} kind="highlight" />
                )}
              <button
                className="text-button danger"
                disabled={action.busy}
                onClick={() => {
                  if (confirm("Delete this annotation?"))
                    void action.run(async () => {
                      const { error } = await database()
                        .from("annotations")
                        .delete()
                        .eq("id", a.id);
                      if (error) throw error;
                      setAnnotations((items) =>
                        items.filter((x) => x.id !== a.id),
                      );
                    });
                }}
              >
                Delete
              </button>
            </div>
          ))}
          {!annotations.length && (
            <p className="muted">
              <small>Your private notes and highlights will appear here.</small>
            </p>
          )}
          <hr />
          {saved && <ProjectShare id={saved.id} kind="paper" />}
          <label>
            Add to a collection
            <select
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
            >
              <option value="">Choose collection</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={!collection || action.busy}
            onClick={() =>
              void action.run(async () => {
                const row = saved ?? (await savePaper(paper));
                setSaved(row);
                const { error } = await database()
                  .from("collection_items")
                  .upsert(
                    { collection_id: collection, saved_paper_id: row.id },
                    { onConflict: "collection_id,saved_paper_id" },
                  );
                if (error) throw error;
              }, "Added to collection.")
            }
          >
            Add paper
          </button>
          <p>
            <Link href="/library" className="inline-link">
              Manage collections
            </Link>
          </p>
        </aside>
      </div>
    </>
  );
}
