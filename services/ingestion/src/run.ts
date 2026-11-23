import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { adapters } from "../../../packages/source-adapters/src/index.js";
import {
  deduplicate,
  type Paper,
} from "../../../packages/shared-types/src/index.js";
import { randomUUID } from "node:crypto";
// Deliberately bounded: one page per configured topic/provider per invocation.
const url = process.env.SUPABASE_URL,
  key =
    process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key)
  throw new Error("Configure Supabase before running ingestion");
const db = createClient(url, key, { auth: { persistSession: false } });
const query = process.env.INGEST_QUERY ?? "comparative genomics";
for (const adapter of adapters) {
  const id = `${adapter.name}:${query}`;
  const { error: jobError } = await db
    .from("ingestion_jobs")
    .upsert({ id }, { onConflict: "id", ignoreDuplicates: true });
  if (jobError) throw new Error("Cannot initialize ingestion job");
  const leaseToken = randomUUID();
  const { data: lease, error } = await db
    .from("ingestion_jobs")
    .update({
      lease_until: new Date(Date.now() + 300000).toISOString(),
      lease_token: leaseToken,
    })
    .eq("id", id)
    .or(`lease_until.is.null,lease_until.lt.${new Date().toISOString()}`)
    .select()
    .maybeSingle();
  if (error) throw new Error("Cannot acquire ingestion lease");
  if (!lease) continue;
  try {
    const page = await adapter.search({
      query,
      limit: 20,
      cursor: lease.cursor ?? undefined,
    });
    for (const p of page.papers) {
      let existingId: string | undefined;
      if (p.doi) {
        const { data } = await db
          .from("papers")
          .select("id")
          .eq("doi", p.doi)
          .maybeSingle();
        existingId = data?.id;
      }
      if (!existingId && p.pmid) {
        const { data } = await db
          .from("papers")
          .select("id")
          .eq("pmid", p.pmid)
          .maybeSingle();
        existingId = data?.id;
      }
      const canonical = existingId ?? p.id;
      let merged = p;
      if (existingId) {
        const { data, error } = await db
          .from("papers")
          .select("metadata")
          .eq("id", existingId)
          .single();
        if (error) throw new Error("Cannot load existing provenance");
        merged = deduplicate([data.metadata as Paper, p])[0]!;
      }
      const { error: saveError } = await db.from("papers").upsert({
        id: canonical,
        title: merged.title,
        doi: merged.doi,
        pmid: merged.pmid,
        published: merged.published?.length === 10 ? merged.published : null,
        metadata: merged,
        updated_at: new Date().toISOString(),
      });
      if (saveError) throw new Error("Metadata persistence failed");
      for (const s of p.sources) {
        const { error: sourceError } = await db.from("paper_sources").upsert(
          {
            paper_id: canonical,
            provider: s.provider,
            external_id: s.id,
            payload: p,
            retrieved_at: s.retrievedAt,
          },
          { onConflict: "provider,external_id" },
        );
        if (sourceError) throw new Error("Provenance persistence failed");
      }
    }
    const { error: cursorError } = await db
      .from("ingestion_jobs")
      .update({
        cursor: page.cursor ?? null,
        lease_until: null,
        lease_token: null,
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("lease_token", leaseToken)
      .select("id");
    if (cursorError) throw new Error("Cursor persistence failed");
    console.log(`${adapter.name}: ${page.papers.length} records`);
  } catch {
    await db
      .from("ingestion_jobs")
      .update({
        lease_until: null,
        lease_token: null,
        last_error: "Provider or persistence failure",
      })
      .eq("id", id)
      .eq("lease_token", leaseToken);
    process.exitCode = 1;
    console.error(`${adapter.name}: ingestion failed; cursor retained`);
  }
}
