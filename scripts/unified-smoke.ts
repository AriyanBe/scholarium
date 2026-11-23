import "dotenv/config";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { supabasePublicConfig } from "../services/api/src/config.js";
const base = new URL(
  process.env.UNIFIED_TEST_ORIGIN || "http://127.0.0.1:3003",
);
assert(["localhost", "127.0.0.1"].includes(base.hostname));
const { url, key } = supabasePublicConfig();
const state = JSON.parse(await readFile(".env.release-test.json", "utf8"));
assert.equal(state.project, url);
const account = state.accounts[0];
assert.match(account.email, /^(?:scholarium|researcher)-qa-[0-9a-f-]+@example\.com$/);
const db = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { data, error } = await db.auth.signInWithPassword({
  email: account.email,
  password: account.password,
});
assert(!error && data.session, "QA sign-in failed");
const headers = { authorization: `Bearer ${data.session.access_token}` };
async function json(path: string) {
  const response = await fetch(new URL(path, base), {
    headers,
    signal: AbortSignal.timeout(90000),
  });
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get("cache-control") || "", /no-store/);
  return response.json();
}
try {
  assert.equal((await json("/api/v1/onboarding")).complete, true);
  await json("/api/v1/workspace");
  const backup = await json("/api/v1/library-backup");
  assert(backup.saved_papers.length > 0);
  assert((await json("/api/v1/feed")).papers.length > 0);
  const paper = await json("/api/v1/paper?ref=doi%3A10.1186%2F1471-2164-9-562");
  assert.equal(paper.paper.doi, "10.1186/1471-2164-9-562");
  const pdf = await fetch(
    new URL("/api/v1/pdf?doi=10.1186%2F1471-2164-9-562", base),
    { headers, signal: AbortSignal.timeout(90000) },
  );
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  assert(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 5)
      .equals(Buffer.from("%PDF-")),
  );
  assert(pdf.headers.get("x-scholarium-pdf-source"));
  assert.equal((await fetch(new URL("/api/v1/workspace", base))).status, 401);
  console.log(
    "PASS unified HTTP: onboarding, workspace, library backup, recommendations, DOI metadata, attributed PDF bytes, anonymous denial. No application data written.",
  );
} finally {
  await db.auth.signOut({ scope: "local" });
}
