import {
  MAX_BACKUP_BYTES,
  prepareBackup,
  previewBackup,
  type LibraryBackup,
} from "../../../packages/shared-types/src/library-backup.js";

// Leave headroom below the default function request limit. Measure the file
// in bytes before reading it, including non-ASCII notes.
export async function readBackupImport(file: Blob) {
  if (file.size > MAX_BACKUP_BYTES)
    throw Error("Choose a backup of 8 MB or less.");
  const body = await file.text();
  if (file.size <= 4_000_000) return { kind: "api", body } as const;
  try {
    return { kind: "direct", backup: prepareBackup(JSON.parse(body)) } as const;
  } catch {
    throw Error("Invalid or unsupported Researcher backup.");
  }
}

export function largeBackupPreview(
  backup: LibraryBackup,
  existing: LibraryBackup,
) {
  return {
    ...previewBackup(backup, existing.saved_papers),
    collections: backup.collections.length,
    annotations: backup.annotations.length,
    progress: backup.reading_progress.length,
  };
}
