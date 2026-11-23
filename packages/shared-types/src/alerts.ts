import { z } from "zod";
export const alertQuery = z.object({
  kind: z.enum(["search", "topic"]).default("search"),
  q: z.string().trim().min(1).max(500),
  yearFrom: z.number().int().min(1600).max(2100).optional(),
  openAccess: z.boolean().optional(),
  articleKind: z.enum(["article", "review", "preprint", "other"]).optional(),
});
