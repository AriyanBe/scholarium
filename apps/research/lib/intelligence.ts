import {
  type GraphView,
  type GraphFilter,
  type GraphNode,
  type ComparisonDocument,
  comparisonFields,
  comparisonKeys,
  graphLimits,
} from "../../../packages/shared-types/src/intelligence";

export function mergeGraph(current: GraphView, incoming: GraphView): GraphView {
  const nodes = new Map(current.nodes.map((node) => [node.id, node]));
  const references = new Map(
    current.nodes.flatMap((node) =>
      node.kind === "paper" && node.ref ? [[node.ref, node.id]] : [],
    ),
  );
  const aliases = new Map<string, string>();
  for (const node of incoming.nodes) {
    const id = nodes.has(node.id)
      ? node.id
      : (node.ref && references.get(node.ref)) || node.id;
    if (!nodes.has(id) && nodes.size >= graphLimits.nodes) continue;
    const old = nodes.get(id);
    nodes.set(id, {
      ...old,
      ...node,
      id,
      label: node.label === node.id && old ? old.label : node.label,
      discipline: node.discipline ?? old?.discipline,
    });
    if (node.ref) references.set(node.ref, id);
    aliases.set(node.id, id);
  }
  const edgeKey = (edge: GraphView["edges"][number]) =>
    JSON.stringify([edge.from, edge.to, edge.kind, edge.via]);
  const edges = new Map(current.edges.map((edge) => [edgeKey(edge), edge]));
  for (const raw of incoming.edges) {
    const from = aliases.get(raw.from);
    const to = aliases.get(raw.to);
    if (!from || !to || from === to) continue;
    const edge = { ...raw, from, to };
    if (edges.size < graphLimits.edges) edges.set(edgeKey(edge), edge);
  }
  return {
    root: current.root,
    nodes: [...nodes.values()],
    edges: [...edges.values()],
  };
}

export function filterGraph(view: GraphView, filters: GraphFilter) {
  const papers = new Set(
    view.nodes
      .filter(
        (node) =>
          node.kind === "paper" &&
          (!filters.year || String(node.year) === filters.year) &&
          (!filters.discipline || node.discipline === filters.discipline),
      )
      .map(({ id }) => id),
  );
  const matching = new Set(
    view.nodes
      .filter((node) => node.kind !== "paper" || papers.has(node.id))
      .map(({ id }) => id),
  );
  const edges = view.edges.filter(
    (edge) =>
      matching.has(edge.from) &&
      matching.has(edge.to) &&
      (filters.relationship === "all" || edge.kind === filters.relationship),
  );
  const connected = new Set(edges.flatMap((edge) => [edge.from, edge.to]));
  const narrowing =
    filters.relationship !== "all" ||
    Boolean(filters.year || filters.discipline);
  return {
    nodes: view.nodes.filter(
      (node) =>
        matching.has(node.id) &&
        (!narrowing ||
          connected.has(node.id) ||
          (filters.relationship === "all" && papers.has(node.id))),
    ),
    edges,
  };
}

export function shortestCitationPath(
  view: Pick<GraphView, "edges">,
  start: string,
  end: string,
) {
  const visited = new Map<string, string | null>([[start, null]]);
  const queue = [start];
  const citations = view.edges.filter(({ kind }) => kind === "cites");
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index]!;
    if (current === end) {
      const path: string[] = [end];
      for (let prior = visited.get(end); prior; prior = visited.get(prior))
        path.push(prior);
      return path.reverse();
    }
    for (const { from, to } of citations) {
      if (from !== current || visited.has(to)) continue;
      visited.set(to, current);
      queue.push(to);
    }
  }
  return null;
}

export function graphPoints(nodes: GraphNode[], root: string) {
  const points = new Map<string, { x: number; y: number }>();
  if (nodes.some(({ id }) => id === root)) points.set(root, { x: 0, y: 0 });
  const others = nodes.filter(({ id }) => id !== root);
  for (const [index, node] of others.entries()) {
    const ring = Math.floor(index / 15);
    const angle =
      (Math.PI * 2 * (index % 15)) / Math.min(15, others.length - ring * 15) -
      Math.PI / 2;
    const radius = 110 + ring * 75;
    points.set(node.id, {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    });
  }
  return points;
}

const csv = (value: string) => {
  const neutral =
    /^[\s\u0000-\u001f]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value)
      ? "'" + value
      : value;
  return '"' + neutral.replaceAll('"', '""') + '"';
};
const md = (value: string) =>
  value.replace(/([\\`*_[\]<>#|])/g, "\\$1").replace(/\r?\n/g, " ");
const sourceLink = (value: string) =>
  new URL(value).href.replaceAll("<", "%3C").replaceAll(">", "%3E");

export function comparisonSignals(data: Pick<ComparisonDocument, "columns">) {
  const direction = (text: string) => {
    const up = /\b(increased|higher|improved)\b/i.test(text);
    const down = /\b(decreased|lower|reduced)\b/i.test(text);
    return up === down ? null : up ? "up" : "down";
  };
  const terms = (text: string) =>
    new Set(
      (text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(
        (word) =>
          ![
            "they",
            "were",
            "that",
            "with",
            "this",
            "then",
            "from",
            "which",
            "increased",
            "higher",
            "improved",
            "decreased",
            "lower",
            "reduced",
          ].includes(word),
      ),
    );
  return (["results", "conclusions"] as const).flatMap((field) => {
    const candidates = data.columns.flatMap(({ paper, cells }) => {
      const entry = cells.find(
        (cell) => cell.field === field && cell.origin === "source excerpt",
      );
      return entry
        ? [
            {
              title: paper.title,
              entry,
              direction: direction(entry.text),
              terms: terms(entry.text),
            },
          ]
        : [];
    });
    const pair = candidates.flatMap((first, index) =>
      candidates.slice(index + 1).flatMap((second) => {
        if (
          !first.direction ||
          !second.direction ||
          first.direction === second.direction
        )
          return [];
        const overlapping = [...first.terms].filter((term) =>
          second.terms.has(term),
        );
        return overlapping.length >= 2 ? [[first, second] as const] : [];
      }),
    )[0];
    return pair ? [{ field, pair }] : [];
  });
}

export function exportComparison(
  data: ComparisonDocument,
  format: "markdown" | "csv",
) {
  if (format === "csv") {
    const rows = [
      [
        "Paper",
        "Identifier",
        "Published",
        "Journal",
        "Indexed citations",
        "Field",
        "Evidence",
        "Attribution",
        "Source locator",
        "Source URL",
      ],
    ];
    for (const { paper, cells } of data.columns)
      for (const field of comparisonKeys) {
        const cell = cells.find((value) => value.field === field);
        rows.push([
          paper.title,
          paper.ref,
          paper.published ?? "",
          paper.journal,
          paper.citations?.toString() ?? "",
          comparisonFields[field],
          cell?.text ?? "",
          cell?.origin ?? "",
          cell?.source.locator ?? "",
          cell?.source.url ?? "",
        ]);
      }
    if (data.observations)
      rows.push([
        "",
        "",
        "",
        "",
        "",
        "Researcher observations",
        data.observations,
        "",
        "",
        "",
      ]);
    return rows.map((row) => row.map(csv).join(",")).join("\r\n") + "\r\n";
  }
  const lines = ["# Paper comparison", ""];
  for (const { paper, cells } of data.columns) {
    lines.push(
      `## ${md(paper.title)}`,
      "",
      [paper.ref, paper.journal, paper.published]
        .filter(Boolean)
        .map((entry) => md(entry!))
        .join(" · "),
      "",
    );
    for (const field of comparisonKeys) {
      const cell = cells.find((value) => value.field === field);
      lines.push(
        `- **${comparisonFields[field]}** ${cell ? `${md(cell.text)} (${cell.origin} · ${md(cell.source.locator)} <${sourceLink(cell.source.url)}>)` : "Evidence unavailable"}`,
      );
    }
    lines.push("");
  }
  if (data.observations)
    lines.push("## Researcher observations", "", md(data.observations), "");
  return lines.join("\n");
}
