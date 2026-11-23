import { z } from "zod";
import { normalizeDOI } from "../../shared-types/src/index.js";
import type { PublicationNotice } from "../../shared-types/src/web.js";
import { request } from "./http.js";

export function publicationNotices(
  doi: string,
  payload: unknown,
): PublicationNotice[] {
  const data = z
    .object({ message: z.object({ items: z.array(z.unknown()) }) })
    .parse(payload);
  const item = z.object({
    DOI: z.string().max(300),
    "update-to": z.array(z.unknown()),
  });
  const update = z.object({
    DOI: z.string().max(300),
    source: z.enum(["publisher", "retraction-watch"]),
    type: z.string().max(50),
    updated: z.object({ "date-time": z.string().optional() }).optional(),
  });
  const notices = new Map<string, PublicationNotice>();
  for (const raw of data.message.items.slice(0, 50)) {
    const parsed = item.safeParse(raw);
    if (!parsed.success) continue;
    const noticeDOI = normalizeDOI(parsed.data.DOI);
    if (!noticeDOI || noticeDOI === doi) continue;
    for (const raw of parsed.data["update-to"].slice(0, 100)) {
      const relation = update.safeParse(raw);
      if (!relation.success || normalizeDOI(relation.data.DOI) !== doi)
        continue;
      const type = relation.data.type
        .toLowerCase()
        .replaceAll("-", " ")
        .replace(/\s+/g, " ");
      const eventType =
        type === "erratum" || type === "corrigendum" ? "correction" : type;
      if (
        eventType !== "retraction" &&
        eventType !== "correction" &&
        eventType !== "expression of concern" &&
        eventType !== "reinstatement"
      )
        continue;
      const timestamp = Date.parse(relation.data.updated?.["date-time"] ?? "");
      const key = eventType + ":" + noticeDOI;
      const source =
        relation.data.source === "publisher"
          ? "Publisher via Crossref"
          : "Retraction Watch via Crossref";
      if (notices.get(key)?.source === "Publisher via Crossref") continue;
      notices.set(key, {
        type: eventType,
        source,
        noticeDOI,
        noticeURL:
          "https://doi.org/" +
          noticeDOI.split("/").map(encodeURIComponent).join("/"),
        date: Number.isFinite(timestamp)
          ? new Date(timestamp).toISOString().slice(0, 10)
          : null,
      });
    }
  }
  return [...notices.values()].sort(
    (a, b) =>
      (b.date ?? "").localeCompare(a.date ?? "") ||
      a.noticeDOI.localeCompare(b.noticeDOI),
  );
}

export async function lookupPublicationNotices(doi: string) {
  if (!/^10\.\d{4,9}\/[a-z0-9._;()/:+-]{1,275}$/.test(doi)) return [];
  const url = new URL("https://api.crossref.org/works");
  url.searchParams.set("filter", "updates:" + doi);
  url.searchParams.set("select", "DOI,update-to");
  url.searchParams.set("rows", "50");
  if (process.env.CONTACT_EMAIL)
    url.searchParams.set("mailto", process.env.CONTACT_EMAIL);
  return publicationNotices(
    doi,
    await (await request(url, { redirect: "error" })).json(),
  );
}
