"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  graphRelationship,
  graphLimits,
  type GraphFilter,
  type GraphNode,
  type GraphPage,
  type GraphPart,
  type GraphView,
} from "../../../packages/shared-types/src/intelligence";
import { api } from "../lib/client";
import {
  filterGraph,
  mergeGraph,
  shortestCitationPath,
} from "../lib/intelligence";
import { paperHref } from "../lib/reader-tabs";
import { Heading } from "./common";
import { ResearchGraphCanvas } from "./research-graph-canvas";
import {
  ResearchPaperPicker,
  SaveResearchArtifact,
  useResearchWorkspace,
} from "./research-workspace";

const initialFilters: GraphFilter = {
  relationship: "all",
  discipline: "",
  year: "",
  search: "",
};
const labels = {
  cites: "Citation",
  related: "Similarity",
  author: "Authorship",
  coauthor: "Coauthorship",
  topic: "Topic classification",
  membership: "Saved membership",
};
const expansions = {
  details: "Authors and topic",
  references: "Cited references",
  citing: "Citing papers",
  related: "Similar papers",
  authored: "Papers by author",
  topic: "Papers in topic",
} as const;

export function ResearchGraph() {
  const params = useSearchParams();
  return (
    <GraphWorkspace
      key={params.toString()}
      initialRef={params.get("ref") ?? ""}
    />
  );
}

function GraphWorkspace({ initialRef }: { initialRef: string }) {
  const router = useRouter();
  const [view, setView] = useState<GraphView | null>(null);
  const [ref, setRef] = useState(initialRef);
  const [selected, setSelected] = useState("");
  const [filters, setFilters] = useState<GraphFilter>(initialFilters);
  const [lastRequest, setLastRequest] = useState<{
    ref: string;
    part: GraphPart;
    next: number | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pathStart, setPathStart] = useState("");
  const [pathEnd, setPathEnd] = useState("");
  const pending = useRef<AbortController | null>(null);
  const selection = view?.nodes.find((node) => node.id === selected);
  const workspace = useResearchWorkspace("graph", (artifact) => {
    if (artifact.kind !== "graph") return;
    setView(artifact.view);
    const nodeIds = new Set(artifact.view.nodes.map(({ id }) => id));
    const selected = artifact.selection?.node;
    const start = artifact.selection?.pathStart;
    const end = artifact.selection?.pathEnd;
    setSelected(
      selected && nodeIds.has(selected) ? selected : artifact.view.root,
    );
    setPathStart(start && nodeIds.has(start) ? start : "");
    setPathEnd(end && nodeIds.has(end) ? end : "");
    setFilters(artifact.filters);
  });
  async function expand(
    input: string,
    part: GraphPart,
    page = 1,
    fresh = false,
  ) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const query = new URLSearchParams({
        ref: input,
        part,
        page: String(page),
      });
      const result = await api<GraphPage>("/v1/research-graph?" + query, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (fresh) {
        setView(result);
        setSelected(result.root);
        setPathStart("");
        setPathEnd("");
        setFilters(initialFilters);
      } else
        setView((current) => (current ? mergeGraph(current, result) : result));
      setLastRequest({ ref: input, part, next: result.nextPage });
      setNotice(
        [
          ...(result.nodes.length === 1
            ? ["No indexed neighbors were returned for this request."]
            : []),
          ...result.warnings,
        ].join(" "),
      );
    } catch (failure) {
      if (!controller.signal.aborted)
        setError(
          failure instanceof Error
            ? failure.message
            : "Unable to load the graph.",
        );
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    if (initialRef) void expand(initialRef, "details", 1, true);
    return () => pending.current?.abort();
  }, [initialRef]);
  const filtered = view ? filterGraph(view, filters) : null;
  const path =
    filtered && pathStart && pathEnd && pathStart !== pathEnd
      ? shortestCitationPath(filtered, pathStart, pathEnd)
      : null;
  const disciplines = [
    ...new Set(
      view?.nodes.flatMap((node) =>
        node.kind === "paper" && node.discipline ? [node.discipline] : [],
      ) ?? [],
    ),
  ].sort();
  const searchText = filters.search.trim().toLowerCase();
  const found =
    filtered?.nodes.filter(
      (node) =>
        !searchText ||
        `${node.label} ${node.ref ?? ""} ${node.discipline ?? ""}`
          .toLowerCase()
          .includes(searchText),
    ) ?? [];
  const labelsById = new Map(view?.nodes.map((node) => [node.id, node.label]));
  const connections =
    filtered?.edges.filter(
      ({ from, to }) => from === selected || to === selected,
    ) ?? [];
  const openPaper = (node: GraphNode) => {
    if (node.ref) router.push(paperHref(node.ref));
  };
  return (
    <>
      <Heading
        eyebrow="SCIENTIFIC INTELLIGENCE"
        title={workspace.savedTitle || "Knowledge graph"}
      >
        Trace indexed references, authorship and research topics. Expand a node
        to see more of its neighborhood.
      </Heading>
      {workspace.restoring && <p role="status">Loading the saved graph…</p>}
      {workspace.restoreError && (
        <p role="alert" className="notice error">
          {workspace.restoreError}
        </p>
      )}
      <ResearchPaperPicker
        project={workspace.project}
        disabled={busy || workspace.restoring}
        onPick={(paper) => {
          setRef(paper);
          void expand(paper, "details", 1, true);
        }}
        onMap={({ title, papers }) => {
          const group = workspace.project ? "scope:project" : "scope:library";
          const nodes = [
            ...new Map(
              papers.map((paper): [string, GraphNode] => [
                paper.ref,
                {
                  id: paper.ref,
                  kind: "paper",
                  ref: paper.ref,
                  label: paper.title,
                  year: /^\d{4}/.test(paper.published ?? "")
                    ? Number(paper.published?.slice(0, 4))
                    : undefined,
                },
              ]),
            ).values(),
          ];
          setView({
            root: group,
            nodes: [{ id: group, kind: "group", label: title }, ...nodes],
            edges: nodes.map(({ id }) => ({
              from: group,
              to: id,
              kind: "membership",
              source: workspace.project
                ? "Researcher project"
                : "Researcher library",
            })),
          });
          setSelected(group);
          setPathStart("");
          setPathEnd("");
          setFilters(initialFilters);
          setLastRequest(null);
          setError("");
          setNotice("");
        }}
      />
      <form
        className="search-form"
        onSubmit={(event) => {
          event.preventDefault();
          void expand(ref, "details", 1, true);
        }}
      >
        <label>
          DOI, PMID, PMCID or OpenAlex work ID
          <input
            value={ref}
            maxLength={400}
            required
            onChange={(event) => setRef(event.target.value)}
          />
        </label>
        <button
          type="submit"
          disabled={busy || workspace.restoring || !ref.trim()}
        >
          Explore paper
        </button>
      </form>
      {busy && <p role="status">Loading OpenAlex relationships…</p>}
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {view && filtered && (
        <>
          <div className="filters graph-filters">
            <label>
              Relationship
              <select
                value={filters.relationship}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    relationship: event.target
                      .value as GraphFilter["relationship"],
                  })
                }
              >
                <option value="all">All relationships</option>
                {graphRelationship.options.map((value) => (
                  <option value={value} key={value}>
                    {labels[value]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Discipline
              <select
                value={filters.discipline}
                onChange={(event) =>
                  setFilters({ ...filters, discipline: event.target.value })
                }
              >
                <option value="">All disciplines</option>
                {disciplines.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              Publication year
              <input
                value={filters.year}
                inputMode="numeric"
                maxLength={4}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    year: event.target.value.replace(/\D/g, ""),
                  })
                }
              />
            </label>
            <label>
              Find a graph node
              <input
                value={filters.search}
                type="search"
                maxLength={100}
                onChange={(event) =>
                  setFilters({ ...filters, search: event.target.value })
                }
              />
            </label>
          </div>
          <p className="muted">
            {view.nodes.length} nodes and {view.edges.length} relationships
            loaded. Limit {graphLimits.nodes} nodes, {graphLimits.edges}{" "}
            relationships.
          </p>
          <ResearchGraphCanvas
            key={view.root}
            view={{ root: view.root, ...filtered }}
            selected={selected}
            path={path ?? []}
            onSelect={setSelected}
            onOpen={openPaper}
          />
          <div className="graph-interaction">
            <section aria-label="Graph node list">
              <h2>Nodes</h2>
              <ul className="graph-node-list">
                {found.map((node) => (
                  <li key={node.id}>
                    <button
                      type="button"
                      aria-pressed={selected === node.id}
                      onClick={() => setSelected(node.id)}
                    >
                      <span>{node.label}</span>{" "}
                      <small>
                        {node.kind}
                        {node.year ? " · " + node.year : ""}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
              {!found.length && <p>No nodes match these filters.</p>}
            </section>
            <section aria-label="Graph node details">
              <h2>Node details</h2>
              {selection ? (
                <>
                  <h3>{selection.label}</h3>
                  <p className="muted">
                    {[selection.kind, selection.year, selection.discipline]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <div className="button-row">
                    {selection.kind === "paper" && selection.ref && (
                      <Link href={paperHref(selection.ref)}>
                        Open in reader
                      </Link>
                    )}
                    {selection.kind === "author" && (
                      <Link
                        href={
                          "/author?" + new URLSearchParams({ id: selection.id })
                        }
                      >
                        Author timeline
                      </Link>
                    )}
                    {(selection.kind === "paper"
                      ? ([
                          "details",
                          "references",
                          "citing",
                          "related",
                        ] as const)
                      : selection.kind === "author"
                        ? (["authored"] as const)
                        : selection.kind === "topic"
                          ? (["topic"] as const)
                          : []
                    ).map((part) => (
                      <button
                        key={part}
                        type="button"
                        disabled={
                          busy || view.nodes.length >= graphLimits.nodes
                        }
                        onClick={() =>
                          void expand(selection.ref ?? selection.id, part)
                        }
                      >
                        {expansions[part]}
                      </button>
                    ))}
                    {lastRequest?.next &&
                      lastRequest.ref === (selection.ref ?? selection.id) && (
                        <button
                          type="button"
                          disabled={
                            busy || view.nodes.length >= graphLimits.nodes
                          }
                          onClick={() =>
                            void expand(
                              lastRequest.ref,
                              lastRequest.part,
                              lastRequest.next!,
                            )
                          }
                        >
                          More {expansions[lastRequest.part].toLowerCase()}
                        </button>
                      )}
                  </div>
                  {selection.kind === "paper" && (
                    <div className="button-row">
                      <button
                        type="button"
                        onClick={() => setPathStart(selection.id)}
                      >
                        Set citation path start
                      </button>
                      <button
                        type="button"
                        onClick={() => setPathEnd(selection.id)}
                      >
                        Set citation path end
                      </button>
                    </div>
                  )}
                  <ul className="graph-edge-list">
                    {connections.map((edge) => (
                      <li key={JSON.stringify(edge)}>
                        <button
                          className="text-button"
                          type="button"
                          onClick={() =>
                            setSelected(
                              edge.from === selected ? edge.to : edge.from,
                            )
                          }
                        >
                          {edge.kind === "cites"
                            ? edge.from === selected
                              ? "Cites"
                              : "Cited by"
                            : labels[edge.kind]}{" "}
                          ·{" "}
                          {labelsById.get(
                            edge.from === selected ? edge.to : edge.from,
                          )}
                        </button>
                        <small className="muted">
                          {edge.source}
                          {edge.via ? " · " + edge.via : ""}
                        </small>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>Select a node to view its relationships.</p>
              )}
            </section>
          </div>
          {(pathStart || pathEnd) && (
            <section
              className="form-section"
              aria-label="Shortest citation path"
            >
              <h2>Shortest citation path</h2>
              <p>
                From {labelsById.get(pathStart) ?? "a paper"} to{" "}
                {labelsById.get(pathEnd) ?? "a paper"}
              </p>
              {path ? (
                <ol>
                  {path.map((id) => (
                    <li key={id}>{labelsById.get(id)}</li>
                  ))}
                </ol>
              ) : (
                pathStart &&
                pathEnd && (
                  <p role="status">
                    Choose distinct endpoints with a connected, directed
                    citation path in the visible graph.
                  </p>
                )
              )}
            </section>
          )}
          <SaveResearchArtifact
            project={workspace.project}
            defaultTitle="Knowledge graph"
            disabled={busy}
            artifact={() => ({
              version: 1,
              kind: "graph",
              view,
              filters,
              selection: { node: selected, pathStart, pathEnd },
            })}
          />
        </>
      )}
    </>
  );
}
