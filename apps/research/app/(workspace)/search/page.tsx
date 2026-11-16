"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { api } from "../../../lib/client";
import type { SearchResult } from "../../../../../packages/shared-types/src/web";
import { PaperCard } from "../../../components/paper-card";
import { Heading, Empty, useAction } from "../../../components/common";
export default function Page() {
  const [query, setQuery] = useState(""),
    [year, setYear] = useState(""),
    [open, setOpen] = useState(false),
    [kind, setKind] = useState("all"),
    [sort, setSort] = useState("relevance"),
    [result, setResult] = useState<SearchResult | null>(null);
  const action = useAction();
  const results =
    result?.papers.filter((p) => kind === "all" || p.kind === kind) ?? [];
  if (sort === "newest")
    results.sort((a, b) =>
      (b.published ?? "").localeCompare(a.published ?? ""),
    );
  if (sort === "citations")
    results.sort((a, b) => (b.citations ?? -1) - (a.citations ?? -1));
  return (
    <>
      <Heading eyebrow="FOLLOW THE EVIDENCE" title="A question is a beginning.">
        Search PubMed, OpenAlex, and Crossref. Every result leads back to its
        source.
      </Heading>
      <form
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            const params = new URLSearchParams({
              q: query.trim(),
              openAccess: String(open),
            });
            if (year) params.set("yearFrom", year);
            setResult(await api("/v1/search?" + params));
          });
        }}
      >
        <label className="sr-only" htmlFor="query">
          Scientific search
        </label>
        <input
          id="query"
          placeholder="Try Tetrahymena comparative genomics"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          minLength={1}
          maxLength={500}
          required
        />
        <button className="primary" disabled={action.busy || !query.trim()}>
          <Search size={17} /> Search
        </button>
      </form>
      <div className="filters">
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
      <p className="muted">
        <small>
          Search again to apply date and access filters. Type and sorting apply
          to this result set. Provider query syntax and metadata coverage vary.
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
        <p className="eyebrow">{results.length} RESULTS IN THIS BATCH</p>
      )}
      {results.map((p) => (
        <PaperCard key={p.id} paper={p} />
      ))}
      {!action.busy && !results.length && (
        <Empty
          title={result ? "No matching results." : "What are you exploring?"}
        >
          {result
            ? "Try a broader query, remove a filter, or retry an unavailable provider."
            : "Search a topic, author, title, DOI, or PMID. No papers are invented or preloaded."}
        </Empty>
      )}
    </>
  );
}
