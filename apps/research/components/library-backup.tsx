"use client";
import { useRef, useState } from "react";
import { api, database, download } from "../lib/client";
import { largeBackupPreview, readBackupImport } from "../lib/backup-import";
import {
  libraryRestoreArgs,
  type LibraryBackup as Snapshot,
} from "../../../packages/shared-types/src/library-backup";

type Preview = {
  added: number;
  duplicate: number;
  collections: number;
  annotations: number;
  progress: number;
};
type Ready = {
  input: Awaited<ReturnType<typeof readBackupImport>>;
  preview: Preview;
  name: string;
};
export function LibraryBackup({
  refreshed,
}: {
  refreshed: () => Promise<void>;
}) {
  const [ready, setReady] = useState<Ready | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const attempt = useRef(0);
  async function run(action: () => Promise<void>) {
    const sequence = ++attempt.current;
    setBusy(true);
    setStatus("");
    try {
      await action();
    } catch (error) {
      if (sequence === attempt.current)
        setStatus(
          error instanceof Error ? error.message : "The backup request failed.",
        );
    } finally {
      if (sequence === attempt.current) setBusy(false);
    }
  }
  return (
    <section className="form-section" aria-label="Library backup">
      <h2>Backup and restore</h2>
      <section className="settings-stack">
        <h3>Download backup</h3>
        <p className="muted">
          JSON includes your library, collections, annotations and reading
          positions. Keep it somewhere private.
        </p>
        <div className="button-row">
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const snapshot = await api<unknown>("/v1/library-backup");
                download(
                  "scholarium-library-" +
                    new Date().toISOString().slice(0, 10) +
                    ".json",
                  JSON.stringify(snapshot),
                  "application/json",
                );
                setStatus("Library backup downloaded.");
              })
            }
          >
            Download JSON backup
          </button>
        </div>
      </section>
      <section className="settings-stack backup-restore">
        <h3>Restore backup</h3>
        <p>
          Select a Scholarium JSON file to preview the records before restoring
          them.
        </p>
        <label>
          Backup file
          <input
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              setReady(null);
              void run(async () => {
                const input = await readBackupImport(file);
                const preview =
                  input.kind === "direct"
                    ? largeBackupPreview(
                        input.backup,
                        await api<Snapshot>("/v1/library-backup"),
                      )
                    : await api<Preview>("/v1/library-backup-preview", {
                        method: "POST",
                        body: input.body,
                      });
                setReady({ input, preview, name: file.name });
              });
            }}
          />
        </label>
        {ready && (
          <div className="panel">
            <h3>{ready.name}</h3>
            <p>
              {ready.preview.added} new papers · {ready.preview.duplicate}{" "}
              matching papers · {ready.preview.collections} collections ·{" "}
              {ready.preview.annotations} annotations · {ready.preview.progress}{" "}
              reading positions
            </p>
            <p>
              Matching records keep their current values. The restore adds
              missing records and memberships. Preferences are included for
              reference.
            </p>
            <div className="button-row">
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    let result: { added: number; duplicates: number };
                    if (ready.input.kind === "direct") {
                      const { data, error } = await database().rpc(
                        "restore_library_backup",
                        libraryRestoreArgs(ready.input.backup),
                      );
                      if (error || !data)
                        throw Error(
                          "Restore could not be confirmed. Preview the backup again before retrying.",
                        );
                      result = data;
                    } else {
                      result = await api("/v1/library-backup-restore", {
                        method: "POST",
                        body: ready.input.body,
                      });
                    }
                    setReady(null);
                    setStatus(
                      `Restore complete. ${result.added} papers added and ${result.duplicates} matching papers kept.`,
                    );
                    await refreshed();
                  })
                }
              >
                Confirm restore of missing records
              </button>
              <button disabled={busy} onClick={() => setReady(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
      <p role="status">{status}</p>
    </section>
  );
}
