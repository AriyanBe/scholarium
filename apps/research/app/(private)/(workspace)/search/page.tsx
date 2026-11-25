"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { api, database } from "../../../../lib/client";
import {
  researchDisciplines,
  type AdvancedSearchResult,
} from "../../../../../../packages/shared-types/src/web";
import { PaperCard } from "../../../../components/paper-card";
import { Heading, Empty, useAction } from "../../../../components/common";
export default function Page() {
  const [query, setQuery] = useState(""),
    [year, setYear] = useState(""),
    [open, setOpen] = useState(false),
    [kind, setKind] = useState("all"),
    [sort, setSort] = useState("relevance"),
    [mode, setMode] = useState("keyword"),
    [discipline, setDiscipline] = useState(""),
    [authorId, setAuthorId] = useState(""),
    [sourceId, setSourceId] = useState(""),
    [submitted, setSubmitted] = useState(""),
    [result, setResult] = useState<AdvancedSearchResult | null>(null);
  const action = useAction();
  const results = result?.papers ?? [];
  const hasExtraFilters = Boolean(
    discipline ||
    authorId ||
    sourceId ||
    mode === "hybrid" ||
    query.length > 500,
  );
  async function loadPage(params: URLSearchParams, page: number) {
    params.set("page", String(page));
    setResult(await api("/v1/advanced-search?" + params));
  }
  return (
    <>
      <Heading eyebrow="FOLLOW THE EVIDENCE" title="A question is a beginning.">
        Search PubMed, OpenAlex, and Crossref. Every result leads back to its
        source.
      </Heading>
      <form
        className="search-form literature-query"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            const params = new URLSearchParams({
              q: query.trim(),
              openAccess: String(open),
              sort,
              mode,
            });
            if (year) params.set("yearFrom", year);
            if (kind !== "all") params.set("kind", kind);
            if (discipline) params.set("discipline", discipline);
            if (authorId.trim()) {
              if (!/^A\d{1,20}$/.test(authorId.trim()))
                throw Error("Enter an OpenAlex author ID such as A123.");
              params.set("authorId", authorId.trim());
            }
            if (sourceId.trim()) {
              if (!/^S\d{1,20}$/.test(sourceId.trim()))
                throw Error("Enter an OpenAlex journal ID such as S123.");
              params.set("sourceId", sourceId.trim());
            }
            const previous = params.toString();
            await loadPage(params, 1);
            setSubmitted(previous);
          });
        }}
      >
        <label className="sr-only" htmlFor="query">
          Scientific search
        </label>
        <input
          id="query"
          placeholder="Search by topic, title, author, or DOI"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          minLength={1}
          maxLength={mode === "hybrid" ? 2000 : 500}
          required
        />
        <button className="primary" disabled={action.busy || !query.trim()}>
          <Search size={17} /> Search
        </button>
      </form>
      <div className="filters literature-filters">
        <label>
          Published since
          <select value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">Any time</option>
            {[
              new Date().getFullYear(),
              new Date().getFullYear() - 2,
              2020,
              2015,
              2010,
            ].map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <label>
          Article type
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="all">All types</option>
            <option value="article">Articles</option>
            <option value="review">Reviews</option>
            <option value="preprint">Preprints</option>
          </select>
        </label>
        <label>
          Sort results
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="relevance">Provider relevance</option>
            <option value="newest">Newest</option>
            <option value="citations">Citation count</option>
          </select>
        </label>
        <label className="inline">
          <input
            type="checkbox"
            checked={open}
            onChange={(e) => setOpen(e.target.checked)}
          />{" "}
          Open access reported
        </label>
      </div>
      <div className="search-options">
        <details>
          <summary>Search mode and provider filters</summary>
          <div className="form-grid">
            <label>
              Mode
              <select
                value={mode}
                onChange={(event) => setMode(event.target.value)}
              >
                <option value="keyword">Keyword</option>
                <option value="hybrid">Keyword + semantic</option>
              </select>
            </label>
            <label>
              Discipline
              <select
                value={discipline}
                onChange={(event) => setDiscipline(event.target.value)}
              >
                <option value="">Any discipline</option>
                {Object.entries(researchDisciplines).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              OpenAlex author ID
              <input
                maxLength={21}
                value={authorId}
                onChange={(event) => setAuthorId(event.target.value)}
              />
            </label>
            <label>
              OpenAlex journal ID
              <input
                maxLength={21}
                value={sourceId}
                onChange={(event) => setSourceId(event.target.value)}
              />
            </label>
          </div>
          {hasExtraFilters && (
            <p className="muted">
              Saved alerts support keyword queries with date, type and
              open-access filters.
            </p>
          )}
          {mode === "hybrid" && (
            <p className="muted">
              Semantic mode sends your query to OpenAlex. Use public research
              terms.
            </p>
          )}
        </details>
        <button
          type="button"
          className="text-button"
          disabled={action.busy || !query.trim() || hasExtraFilters}
          onClick={() =>
            void action.run(async () => {
              const savedQuery = {
                kind: "search",
                q: query.trim(),
                openAccess: open,
                ...(year ? { yearFrom: Number(year) } : {}),
                ...(kind !== "all" ? { articleKind: kind } : {}),
              };
              const { error } = await database()
                .from("saved_searches")
                .insert({ name: savedQuery.q, query: savedQuery });
              if (error)
                throw Error("Search could not be saved for notifications.");
            }, "Search saved. Manage alerts in Notifications.")
          }
        >
          Save search for alerts
        </button>
      </div>
      <p className="muted">
        <small>
          Submit the search to apply filters. Provider coverage varies.
        </small>
      </p>
      {action.status}
      {action.busy && (
        <p className="loading" role="status">
          Searching scientific sources…
        </p>
      )}
      {result?.warnings.map((w) => (
        <div className="notice" key={w}>
          {w}
        </div>
      ))}
      {result && !action.busy && (
        <p className="eyebrow">
          {result.total} {result.mode === "hybrid" ? "HYBRID" : "KEYWORD"}{" "}
          MATCHES IN THIS PROVIDER BATCH
        </p>
      )}
      {results.map((p) => (
        <PaperCard key={p.id} paper={p} />
      ))}
      {result && result.total > 15 && (
        <nav className="button-row" aria-label="Search result pages">
          <button
            disabled={action.busy || result.page === 1}
            onClick={() =>
              void action.run(() =>
                loadPage(new URLSearchParams(submitted), result.page - 1),
              )
            }
          >
            Previous page
          </button>
          <span>
            Page {result.page} of {Math.ceil(result.total / 15)}
          </span>
          <button
            disabled={action.busy || result.page * 15 >= result.total}
            onClick={() =>
              void action.run(() =>
                loadPage(new URLSearchParams(submitted), result.page + 1),
              )
            }
          >
            Next page
          </button>
        </nav>
      )}
      {!action.busy && !results.length && (
        <Empty
          title={result ? "No matching results." : "What are you exploring?"}
        >
          {result
            ? "Try a broader query, remove a filter, or retry an unavailable provider."
            : "Enter a topic, publication title, DOI, or PMID to find papers."}
        </Empty>
      )}
    </>
  );
}
