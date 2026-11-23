import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { alertQuery } from "../../../packages/shared-types/src/alerts.js";
import {
  deduplicate,
  paperSchema,
  type Paper,
  type SearchOptions,
  type SourceAdapter,
} from "../../../packages/shared-types/src/index.js";
import { paperKeys } from "../../../packages/shared-types/src/library-backup.js";
import { canonicalPaperId } from "../../../packages/shared-types/src/web.js";
import { MetadataCache } from "../../api/src/cache.js";

type Subscription = {
  reason: string;
  created: string;
  options: SearchOptions;
  kind?: Paper["kind"];
};
export function notificationCandidates(
  papers: Paper[],
  since: string,
  today: string,
  kind?: Paper["kind"],
) {
  return deduplicate(papers).filter((paper) => {
    const valid = paperSchema.safeParse(paper);
    return (
      valid.success &&
      paper.published &&
      z.iso.date().safeParse(paper.published).success &&
      paper.published >= since &&
      paper.published <= today &&
      (!kind || paper.kind === kind)
    );
  });
}

export async function generateNotifications(
  db: SupabaseClient,
  source: SourceAdapter,
  now = new Date(),
) {
  const day = (date: Date) => date.toISOString().slice(0, 10);
  const today = day(now);
  const horizon = day(new Date(now.getTime() - 14 * 86400_000));
  const cache = new MetadataCache<Paper[]>(60 * 60_000, 100);
  let inserted = 0,
    failures = 0;
  async function* rows(
    table: string,
    columns: string,
    key: string,
    filter: (query: any) => any,
  ) {
    let cursor: string | undefined;
    for (;;) {
      let request = filter(db.from(table).select(columns))
        .order(key)
        .limit(100);
      if (cursor) request = request.gt(key, cursor);
      const result = await request;
      if (result.error) throw Error("Notification subscription query failed.");
      for (const row of result.data) yield row as Record<string, any>;
      if (result.data.length < 100) break;
      cursor = result.data.at(-1)[key];
    }
  }
  async function scan(user: string, since: string, sub: Subscription) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(sub.created)) return;
    const from = [horizon, since.slice(0, 10), sub.created.slice(0, 10)]
      .sort()
      .at(-1)!;
    if (from > today) return;
    const options = { ...sub.options, publishedFrom: from, limit: 30 };
    try {
      const papers = await cache.get(JSON.stringify(options), async () => {
        const first = await source.search(options);
        if (!first.cursor || first.papers.length < 30) return first.papers;
        const second = await source.search({
          ...options,
          cursor: first.cursor,
        });
        return [...first.papers, ...second.papers];
      });
      for (const paper of notificationCandidates(
        papers,
        from,
        today,
        sub.kind,
      )) {
        const snapshot = paperSchema.parse(paper);
        if (Buffer.byteLength(JSON.stringify(snapshot)) > 170000) continue;
        const { data, error } = await db.rpc("queue_paper_notification", {
          owner: user,
          keys: paperKeys(snapshot, canonicalPaperId(snapshot)),
          snapshot,
          reason: sub.reason.slice(0, 600),
        });
        if (error) throw Error("Notification write failed.");
        if (data) inserted++;
      }
    } catch {
      failures++;
    }
  }
  for await (const pref of rows(
    "user_preferences",
    "user_id,notifications_enabled,notifications_since",
    "user_id",
    (q) => q.eq("notifications_enabled", true),
  )) {
    const user = pref.user_id as string;
    const since = pref.notifications_since as string | null;
    if (!since) continue;
    for await (const follow of rows(
      "research_follows",
      "id,kind,provider_id,label,created_at",
      "id",
      (q) => q.eq("user_id", user),
    )) {
      if (
        !(follow.kind === "author" && /^A\d+$/.test(follow.provider_id)) &&
        !(follow.kind === "journal" && /^S\d+$/.test(follow.provider_id))
      )
        continue;
      await scan(user, since, {
        reason: `Followed ${follow.kind}: ${follow.label}`,
        created: follow.created_at,
        options: {
          query: "",
          ...(follow.kind === "author"
            ? { authorIds: [follow.provider_id] }
            : { sourceIds: [follow.provider_id] }),
        },
      });
    }
    for await (const search of rows(
      "saved_searches",
      "id,name,query,created_at",
      "id",
      (q) => q.eq("user_id", user),
    )) {
      const result = alertQuery.safeParse(search.query);
      if (!result.success) continue;
      const { kind, q, yearFrom, openAccess, articleKind } = result.data;
      await scan(user, since, {
        reason: `${kind === "topic" ? "Followed topic" : "Saved search"}: ${search.name}`,
        created: search.created_at,
        options: { query: q, openAccess },
        kind: articleKind,
        ...(yearFrom
          ? {
              created: new Date(
                Math.max(
                  Date.parse(search.created_at),
                  Date.UTC(yearFrom, 0, 1),
                ),
              ).toISOString(),
            }
          : {}),
      });
    }
  }
  return { inserted, failures };
}
