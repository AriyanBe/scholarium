import { z } from "zod";

export const graphLimits = {
  nodes: 80,
  edges: 200,
  pageSize: 12,
  pages: 5,
} as const;
export const graphPart = z.enum([
  "details",
  "references",
  "citing",
  "related",
  "authored",
  "topic",
]);
export const graphRelationship = z.enum([
  "cites",
  "related",
  "author",
  "coauthor",
  "topic",
  "membership",
]);
export const graphNode = z.object({
  id: z.string().min(1).max(400),
  kind: z.enum(["paper", "author", "topic", "group"]),
  label: z.string().min(1).max(350),
  ref: z.string().min(1).max(400).optional(),
  year: z.number().int().min(1000).max(2200).optional(),
  discipline: z.string().max(160).optional(),
});
export const graphEdge = z.object({
  from: z.string().min(1).max(400),
  to: z.string().min(1).max(400),
  kind: graphRelationship,
  source: z.preprocess((value) => {
    if (value === "Researcher library") return "Scholarium library";
    if (value === "Researcher project") return "Scholarium project";
    return value;
  }, z.enum(["OpenAlex", "Scholarium library", "Scholarium project"])),
  via: z.string().max(350).optional(),
});
export const graphView = z
  .object({
    root: z.string().min(1).max(400),
    nodes: z.array(graphNode).min(1).max(graphLimits.nodes),
    edges: z.array(graphEdge).max(graphLimits.edges),
  })
  .refine(({ root, nodes, edges }) => {
    const ids = new Set(nodes.map(({ id }) => id));
    return (
      ids.has(root) &&
      ids.size === nodes.length &&
      edges.every(({ from, to }) => from !== to && ids.has(from) && ids.has(to))
    );
  }, "The graph contains a missing or duplicate node.");
export const graphFilter = z.object({
  relationship: z.union([z.literal("all"), graphRelationship]),
  discipline: z.string().max(160),
  year: z
    .string()
    .max(4)
    .regex(/^\d{0,4}$/),
  search: z.string().max(100),
});
export type GraphNode = z.infer<typeof graphNode>;
export type GraphEdge = z.infer<typeof graphEdge>;
export type GraphView = z.infer<typeof graphView>;
export type GraphFilter = z.infer<typeof graphFilter>;
export type GraphPart = z.infer<typeof graphPart>;
export type GraphPage = GraphView & {
  nextPage: number | null;
  warnings: string[];
};

export const comparisonFields = {
  question: "Research question",
  hypothesis: "Hypothesis",
  methods: "Methodology",
  sample: "Sample size",
  datasets: "Datasets",
  results: "Results",
  limitations: "Limitations",
  conclusions: "Conclusions",
} as const;
export const comparisonKeys = Object.keys(
  comparisonFields,
) as (keyof typeof comparisonFields)[];
export const comparisonEvidence = z.object({
  locator: z.string().trim().min(1).max(220),
  kind: z.enum(["abstract", "full text", "user source"]),
  url: z
    .url()
    .max(1600)
    .refine((value) => {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    }),
});
export const comparisonPaper = z.object({
  ref: z.string().min(1).max(400),
  title: z.string().min(1).max(350),
  authors: z.string().max(400),
  journal: z.string().max(250),
  published: z.string().max(20).nullable(),
  doi: z.string().max(350).nullable(),
  citations: z.number().nonnegative().nullable(),
});
export const comparisonCell = z.object({
  field: z.enum([
    "question",
    "hypothesis",
    "methods",
    "sample",
    "datasets",
    "results",
    "limitations",
    "conclusions",
  ]),
  text: z.string().trim().min(1).max(600),
  origin: z.enum(["source excerpt", "researcher entry"]),
  source: comparisonEvidence,
});
export const comparisonColumn = z.object({
  paper: comparisonPaper,
  cells: z
    .array(comparisonCell)
    .max(8)
    .refine(
      (cells) => new Set(cells.map(({ field }) => field)).size === cells.length,
    ),
});
export const comparisonDocument = z.object({
  columns: z
    .array(comparisonColumn)
    .min(2)
    .max(10)
    .refine(
      (columns) =>
        new Set(columns.map(({ paper }) => paper.ref)).size === columns.length,
    ),
  observations: z.string().max(6000),
});
export const researchArtifact = z.discriminatedUnion("kind", [
  z.object({
    version: z.literal(1),
    kind: z.literal("graph"),
    view: graphView,
    filters: graphFilter,
    selection: z
      .object({
        node: z.string().max(400),
        pathStart: z.string().max(400),
        pathEnd: z.string().max(400),
      })
      .optional(),
  }),
  z.object({
    version: z.literal(1),
    kind: z.literal("comparison"),
    comparison: comparisonDocument,
  }),
]);
export type ComparisonColumn = z.infer<typeof comparisonColumn>;
export type ComparisonCell = z.infer<typeof comparisonCell>;
export type ComparisonEvidence = z.infer<typeof comparisonEvidence>;
export type ComparisonDocument = z.infer<typeof comparisonDocument>;
export type ResearchArtifact = z.infer<typeof researchArtifact>;
