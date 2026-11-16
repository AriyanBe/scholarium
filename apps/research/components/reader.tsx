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
  savedPaper,
  savePaper,
} from "../lib/client";
import { useAction, Empty } from "./common";
import { PDFReader } from "./pdf-reader";
export function Reader() {
  const params = useSearchParams(),
    reference = params.get("ref");
  const [paper, setPaper] = useState<Paper | null>(null),
    [saved, setSaved] = useState<SavedPaper | null>(null),
    [full, setFull] = useState<FullText | null>(null),
    [mode, setMode] = useState<"abstract" | "full" | "pdf">("abstract"),
    [annotations, setAnnotations] = useState<Annotation[]>([]),
    [progress, setProgress] = useState<ReadingProgress | null>(null),
    [routes, setRoutes] = useState<Paper["access"]>([]),
    [collections, setCollections] = useState<Collection[]>([]),
    [collection, setCollection] = useState(""),
    [note, setNote] = useState(""),
    [pdf, setPDF] = useState<ArrayBuffer | null>(null),
    [loading, setLoading] = useState(true),
    [quote, setQuote] = useState("");
  const action = useAction(),
    text = useRef<HTMLDivElement>(null),
    token = useRef(crypto.randomUUID().replaceAll("-", ""));
  useEffect(() => {
    let active = true;
    setLoading(true);
    setPaper(null);
    setFull(null);
    setPDF(null);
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
        setPaper(p);
        setRoutes(p.access);
        const id = canonicalPaperId(p);
        const [row, notes, groups, state] = await Promise.all([
          savedPaper(p),
          allRows<Annotation>("annotations", { column: "paper_id", value: id }),
          allRows<Collection>("collections"),
          database()
            .from("reading_progress")
            .select("*")
            .eq("paper_id", id)
            .maybeSingle(),
        ]);
        if (state.error) throw state.error;
        if (active) {
          setSaved(row);
          setAnnotations(notes);
          setCollections(groups);
          setProgress(state.data);
        }
        if (p.doi) {
          const access = await api<{
            routes: Paper["access"];
            warnings: string[];
          }>("/v1/access?" + new URLSearchParams({ doi: p.doi }));
          if (active) setRoutes(access.routes);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reference]);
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
  async function saveProgress(page: number, fraction: number) {
    if (!paper) return;
    const { error } = await database()
      .from("reading_progress")
      .upsert(
        {
          paper_id: canonicalPaperId(paper),
          page,
          fraction,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,paper_id" },
      );
    if (error) throw error;
    setProgress({ paper_id: canonicalPaperId(paper), page, fraction });
  }
  function selectedQuote() {
    const s = window.getSelection();
    if (
      s?.rangeCount &&
      text.current?.contains(s.getRangeAt(0).commonAncestorContainer)
    )
      setQuote(s.toString().trim());
  }
  async function readFull() {
    if (!paper?.doi) return;
    await action.run(async () => {
      const article = await api<FullText>(
        "/v1/fulltext?" + new URLSearchParams({ doi: paper.doi! }),
      );
      setFull(article);
      if (article.available) {
        setMode("full");
        if (!progress) await saveProgress(0, 0);
      } else action.setMessage(article.reason ?? "Full text unavailable.");
    });
  }
  async function importPDF(file: File) {
    if (file.size > 100_000_000)
      throw Error("Choose a PDF smaller than 100 MB.");
    const bytes = await file.arrayBuffer();
    const header = new TextDecoder().decode(bytes.slice(0, 5));
    if (header !== "%PDF-") throw Error("The selected file is not a PDF.");
    setPDF(bytes);
    setMode("pdf");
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
  function highlighted(content: string) {
    const quotes = annotations
      .filter((a) => a.kind === "highlight" && a.bounds?.document === sourceId)
      .map((a) => a.bounds?.quote)
      .filter((q): q is string => !!q);
    const matches = quotes
      .flatMap((q) => {
        const at = content.indexOf(q);
        return at >= 0 ? [{ start: at, end: at + q.length }] : [];
      })
      .sort((a, b) => a.start - b.start);
    const pieces: React.ReactNode[] = [];
    let offset = 0;
    for (const m of matches) {
      if (m.start < offset) continue;
      pieces.push(
        content.slice(offset, m.start),
        <mark key={m.start}>{content.slice(m.start, m.end)}</mark>,
      );
      offset = m.end;
    }
    pieces.push(content.slice(offset));
    return pieces;
  }
  return (
    <>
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
      <p className="muted">{paper.authors.join(", ")}</p>
      {paper.doi && <p className="eyebrow">DOI: {paper.doi}</p>}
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
        <button
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              const result = await api<{ duplicate?: boolean }>(
                "/v1/zotero/items",
                {
                  method: "POST",
                  body: JSON.stringify({ paper, writeToken: token.current }),
                },
              );
              action.setMessage(
                result.duplicate
                  ? "This DOI is already in Zotero."
                  : "Zotero confirmed the reference was created.",
              );
            })
          }
        >
          Save to Zotero
        </button>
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
          onClick={() => setMode("abstract")}
        >
          Abstract
        </button>
        <button
          aria-pressed={mode === "full"}
          disabled={!paper.doi || action.busy}
          onClick={() => void readFull()}
        >
          Open-access full text
        </button>
        <button aria-pressed={mode === "pdf"} onClick={() => setMode("pdf")}>
          PDF reader
        </button>
      </div>
      <div className="reader-layout">
        <section>
          {mode === "pdf" ? (
            <>
              <div className="panel">
                <label>
                  Import a PDF you are authorized to retain
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void action.run(() => importPDF(file));
                    }}
                  />
                </label>
                <p>
                  No PDF is uploaded to our servers. Your highlights and page
                  progress are private and synchronized.
                </p>
              </div>
              {pdf && (
                <PDFReader
                  bytes={pdf}
                  annotations={annotations}
                  startPage={progress?.page ?? 0}
                  onHighlight={(page, quote, bounds) =>
                    addAnnotation("highlight", quote, page, bounds)
                  }
                  onProgress={saveProgress}
                />
              )}
            </>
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
                      await saveProgress(0, 1);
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
                      Open-access article text · Europe PMC · {full?.license}.
                      This text view omits figures, tables and complex
                      equations; consult the original for those details.
                    </p>
                    {full?.sections.map((s, i) => (
                      <section key={i}>
                        <h2>{s.heading}</h2>
                        {s.paragraphs.map((p, j) => (
                          <p key={j}>{highlighted(p)}</p>
                        ))}
                      </section>
                    ))}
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
          <section className="form-section">
            <h2>Original sources & access</h2>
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
                    {r.kind} <ArrowUpRight size={12} />
                  </a>
                ))}
              <Link href="/institutions" className="inline-link">
                Institutional access
              </Link>
            </div>
            <p>
              <small>
                Licensed publishers may require their own browser reader.
                Researcher does not bypass paywalls or embedding restrictions.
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
        <aside className="reader-aside">
          <p className="eyebrow">YOUR MARGINS</p>
          <h2>Notes & highlights</h2>
          {progress && (
            <p className="muted">
              <small>
                Reading progress: {Math.round(progress.fraction * 100)}%
              </small>
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action.run(async () => {
                await addAnnotation(
                  "note",
                  note,
                  mode === "pdf" ? (progress?.page ?? 0) : 0,
                  { document: sourceId },
                );
                setNote("");
              }, "Note saved.");
            }}
          >
            <label>
              Private note
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={10000}
                required
              />
            </label>
            <button disabled={action.busy || !note.trim()}>Save note</button>
          </form>
          {annotations.map((a) => (
            <div key={a.id} className="annotation">
              {a.kind === "highlight" ? (
                <blockquote>{a.text}</blockquote>
              ) : (
                <p>{a.text}</p>
              )}
              <small>
                {a.kind} · page {a.page + 1}
              </small>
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
