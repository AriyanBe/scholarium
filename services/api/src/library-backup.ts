import type { ApiRouter, ApiRequest } from "./transport.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BACKUP_TABLES,
  MAX_BACKUP_BYTES,
  libraryFormat,
  libraryRestoreArgs,
  prepareBackup,
  previewBackup,
} from "../../../packages/shared-types/src/library-backup.js";

function error(message: string, statusCode: number) {
  return Object.assign(Error(message), { statusCode });
}

async function snapshot(db: SupabaseClient, owner: string) {
  const manifest = {
    format: libraryFormat,
    version: 1,
    exportedAt: new Date().toISOString(),
  };
  const backup: Record<string, unknown> = { manifest };
  let bytes = 4096;
  for (const [table, columns] of Object.entries(BACKUP_TABLES)) {
    if (table === "user_preferences") {
      const result = await db
        .from(table)
        .select(columns)
        .eq("user_id", owner)
        .maybeSingle();
      if (result.error) throw Error("Could not read preferences");
      backup[table] = result.data;
      continue;
    }
    const rows: unknown[] = [];
    // Keyset pagination bounds each response even for large personal libraries.
    let cursor: string | undefined;
    for (;;) {
      let query = db
        .from(table)
        .select(
          columns.includes("id,") && columns.startsWith("id,")
            ? columns
            : "id," + columns,
        )
        .eq("user_id", owner)
        .order("id")
        .limit(50);
      if (cursor) query = query.gt("id", cursor);
      const result = await query;
      if (result.error) throw Error("Could not read library");
      const page = result.data as unknown as ({ id: string } & Record<
        string,
        unknown
      >)[];
      for (const row of page) {
        bytes += Buffer.byteLength(JSON.stringify(row)) + 1;
        if (bytes > MAX_BACKUP_BYTES)
          throw error("This library exceeds the 8 MB backup limit.", 413);
        rows.push(row);
      }
      if (page.length < 50) break;
      cursor = page.at(-1)?.id;
    }
    backup[table] = rows;
  }
  return prepareBackup(backup);
}

export function registerLibraryBackup(
  app: Pick<ApiRouter, "get" | "post" | "delete">,
  authorize: (
    req: ApiRequest,
  ) => Promise<{ db: SupabaseClient; user: { id: string } }>,
) {
  app.get("/v1/library-backup", async (req, reply) => {
    const { db, user } = await authorize(req);
    return reply
      .header("Cache-Control", "private, no-store")
      .send(await snapshot(db, user.id));
  });
  const options = {
    bodyLimit: MAX_BACKUP_BYTES,
    config: { rateLimit: { max: 6, timeWindow: "1 minute" } },
  };
  app.post("/v1/library-backup-preview", options, async (req, reply) => {
    const { db, user } = await authorize(req);
    const backup = validate(req.body);
    const existing = await snapshot(db, user.id);
    return reply.header("Cache-Control", "private, no-store").send({
      ...previewBackup(backup, existing.saved_papers),
      collections: backup.collections.length,
      annotations: backup.annotations.length,
      progress: backup.reading_progress.length,
    });
  });
  app.post("/v1/library-backup-restore", options, async (req, reply) => {
    const { db } = await authorize(req);
    const backup = validate(req.body);
    const result = await db.rpc("restore_library_backup", libraryRestoreArgs(backup));
    if (result.error)
      throw error(
        "Backup could not be restored. No records from this attempt were saved.",
        422,
      );
    return reply.header("Cache-Control", "private, no-store").send(result.data);
  });
}

function validate(input: unknown) {
  try {
    return prepareBackup(input);
  } catch {
    throw error("Invalid or unsupported Scholarium backup.", 400);
  }
}
