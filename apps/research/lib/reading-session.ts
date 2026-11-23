import type { Paper } from "../../../packages/shared-types/src/index";
import type { ReadingProgress } from "../../../packages/shared-types/src/web";
import { database } from "./client";

type Patch = Partial<
  Omit<ReadingProgress, "paper_id" | "last_opened_at" | "updated_at">
> & {
  paper?: Paper;
  opened?: boolean;
};
type Entry = {
  patch: Patch;
  at: number;
  timer?: ReturnType<typeof setTimeout>;
  write?: Promise<void>;
};
const entries = new Map<string, Entry>();
let clock = 0;
const pendingKey = (key: string) => "researcher:pending-reading:" + key;

function pending(key: string): Entry | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(pendingKey(key)) ?? "null");
    if (
      value &&
      typeof value.at === "number" &&
      value.patch &&
      typeof value.patch === "object"
    )
      return { at: value.at, patch: value.patch };
  } catch {
    /* no local storage */
  }
}

export function queueReading(
  owner: string,
  id: string,
  patch: Patch,
  failed: () => void,
) {
  const key = owner + ":" + id;
  const durable = pending(key);
  const entry = entries.get(key) ?? durable ?? { patch: {}, at: 0 };
  clock = Math.max(Date.now(), clock + 1, (durable?.at ?? 0) + 1);
  entry.at = clock;
  Object.assign(entry.patch, patch);
  // Keep only positional data for refresh recovery. Never persist document bytes or metadata here.
  const position = Object.fromEntries(
    Object.entries({ ...durable?.patch, ...entry.patch }).filter(([field]) =>
      [
        "mode",
        "page",
        "fraction",
        "pdf_zoom",
        "full_scroll",
        "completed",
      ].includes(field),
    ),
  );
  if (Object.keys(position).length) {
    try {
      localStorage.setItem(
        pendingKey(key),
        JSON.stringify({ at: entry.at, patch: position }),
      );
    } catch {
      /* database sync remains available */
    }
  }
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => void flushReading(owner, id, failed), 500);
  entries.set(key, entry);
}

export async function flushReading(
  owner: string,
  id: string,
  failed: () => void,
) {
  const key = owner + ":" + id;
  const entry = entries.get(key) ?? pending(key);
  if (!entry) return;
  entries.set(key, entry);
  clearTimeout(entry.timer);
  const patch = entry.patch;
  const at = entry.at;
  entry.patch = {};
  if (Object.keys(patch).length) {
    entry.write = (entry.write ?? Promise.resolve())
      .then(async () => {
        const db = database();
        const { data } = await db.auth.getSession();
        if (data.session?.user.id !== owner) return;
        const { error } = await db.rpc("save_reading_session", {
          p_id: id,
          p_patch: patch,
          p_at: new Date(at).toISOString(),
        });
        if (error) throw error;
        try {
          if ((pending(key)?.at ?? Infinity) <= at)
            localStorage.removeItem(pendingKey(key));
        } catch {
          /* a later load can retry the same idempotent write */
        }
      })
      .catch(failed);
  }
  const write = entry.write;
  await write;
  if (write === entry.write && !Object.keys(entry.patch).length)
    entries.delete(key);
}
