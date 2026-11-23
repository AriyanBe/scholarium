import type { SupabaseClient } from "@supabase/supabase-js";
import {
  normalizeDOI,
  paperSchema,
} from "../../../packages/shared-types/src/index.js";
import { canonicalPaperId } from "../../../packages/shared-types/src/web.js";
import { openAlexWorks } from "../../../packages/source-adapters/src/index.js";
import { request } from "../../../packages/source-adapters/src/http.js";
import { lookupPublicationNotices } from "../../../packages/source-adapters/src/publication-status.js";
import { MetadataCache } from "../../api/src/cache.js";
import { notificationCandidates } from "./notifications.js";

async function citingWorks(doi: string, since: string) {
  const url = new URL(
    "https://api.openalex.org/works/https://doi.org/" + encodeURIComponent(doi),
  );
  if (process.env.OPENALEX_API_KEY)
    url.searchParams.set("api_key", process.env.OPENALEX_API_KEY);
  url.searchParams.set("select", "id,doi");
  const response = await request(url, { redirect: "error" }).catch(
    (error: unknown) => {
      if (error instanceof Error && error.message === "Provider HTTP 404")
        return null;
      throw error;
    },
  );
  if (!response) return [];
  const work = await response.json();
  const id =
    typeof work.id === "string"
      ? /^https:\/\/openalex\.org\/(W\d{1,20})$/.exec(work.id)?.[1]
      : null;
  if (!id || normalizeDOI(work.doi) !== doi) return [];
  const { works } = await openAlexWorks({
    query: "",
    cites: id,
    publishedFrom: since,
    limit: 30,
  });
  return works.map(({ paper }) => paper);
}

type Monitored = {
  id: string;
  owner: string;
  doi: string;
  citations: boolean;
  notices: boolean;
  since: string;
};
export async function scanPublicationAlerts(
  db: SupabaseClient,
  now = new Date(),
  providers = {
    notices: lookupPublicationNotices,
    citations: citingWorks,
  },
) {
  const day = (value: Date) => value.toISOString().slice(0, 10);
  const today = day(now);
  const horizon = day(new Date(now.getTime() - 14 * 86_400_000));
  const citations = new MetadataCache<Awaited<ReturnType<typeof citingWorks>>>(
    3600_000,
    200,
  );
  const notices = new MetadataCache<
    Awaited<ReturnType<typeof lookupPublicationNotices>>
  >(3600_000, 200);
  let cursor: string | null = null;
  let inserted = 0;
  let failures = 0;

  async function queue(
    row: Monitored,
    key: string,
    payload: Record<string, unknown>,
  ) {
    const { data, error } = await db.rpc("queue_publication_alert", {
      owner: row.owner,
      target_doi: row.doi,
      event_key: key,
      event_payload: { ...payload, detectedAt: now.toISOString() },
    });
    if (error) throw Error("Publication alert write failed.");
    if (data) inserted++;
  }
  for (;;) {
    const { data, error } = await db.rpc("monitored_publications", {
      after_id: cursor,
    });
    if (error) throw Error("Unable to read publication alert subscriptions.");
    const rows = data as Monitored[];
    for (const row of rows) {
      if (row.notices) {
        try {
          for (const event of await notices.get(row.doi, () =>
            providers.notices(row.doi),
          ))
            await queue(row, `${row.doi}:${event.type}:${event.noticeDOI}`, {
              ...event,
            });
        } catch {
          failures++;
        }
      }
      if (row.citations) {
        const since = [row.since.slice(0, 10), horizon].sort()[1]!;
        try {
          const candidates = await citations.get(`${row.doi}:${since}`, () =>
            providers.citations(row.doi, since),
          );
          for (const candidate of notificationCandidates(
            candidates,
            since,
            today,
          )) {
            const paper = paperSchema.parse(candidate);
            if (
              paper.doi === row.doi ||
              Buffer.byteLength(JSON.stringify(paper)) > 130_000
            )
              continue;
            await queue(row, `${row.doi}:citation:${canonicalPaperId(paper)}`, {
              type: "citation",
              source: "OpenAlex",
              paper,
            });
          }
        } catch {
          failures++;
        }
      }
    }
    if (rows.length < 100) break;
    cursor = rows.at(-1)!.id;
  }
  return { inserted, failures };
}
