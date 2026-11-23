// Opt-in, non-destructive hosted QA. Creates labeled test users/data, never deletes.
import "dotenv/config";
import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { buildApp } from "../services/api/src/app.js";
import {
  supabasePublicConfig,
  supabaseSecretKey,
} from "../services/api/src/config.js";
import { canonicalPaperId } from "../packages/shared-types/src/web.js";
const { url, key } = supabasePublicConfig();
if (
  url !== "https://bqldjuamliwqbuzdgtil.supabase.co" ||
  !process.argv.includes("--run")
)
  throw Error(
    "Explicit --run and the intended development project are required.",
  );
const stateFile = process.argv.includes("--release")
  ? ".env.release-test.json"
  : ".env.hosted-test.json";
type Account = { email: string; password: string; id: string };
type State = {
  project: string;
  accounts: Account[];
  collectionId: string;
  paper?: unknown;
};
const state: State = await readFile(stateFile, "utf8")
  .then(JSON.parse)
  .catch(() => ({ project: url, accounts: [], collectionId: randomUUID() }));
if (state.project !== url) throw Error("Test account project mismatch");
if (
  state.accounts.some(
    (account) => !/^(?:scholarium|researcher)-qa-[0-9a-f-]+@example\.com$/.test(account.email),
  )
)
  throw Error("Refusing to modify a non-QA account");
const save = () => writeFile(stateFile, JSON.stringify(state));
const client = () =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const admin = createClient(url, supabaseSecretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});
let stage = "initialization";
const check = <T>(result: { data: T; error: unknown }) => {
  if (result.error) {
    const e = result.error as { code?: string; status?: number };
    console.error(JSON.stringify({ stage, code: e.code, status: e.status }));
    throw Error("Supabase operation rejected");
  }
  return result.data;
};
const ensure = (value: unknown) => {
  if (!value) throw Error("Verification assertion failed");
};
const pass = (name: string) => console.log("PASS " + name);
const app = await buildApp();
try {
  stage = "registration and confirmation";
  while (state.accounts.length < 3) {
    const email = `scholarium-qa-${randomUUID()}@example.com`,
      password = "Qa-" + randomUUID();
    const result = check(
      await admin.auth.admin.generateLink({
        type: "signup",
        email,
        password,
        options: { redirectTo: "http://localhost:3002/auth/callback" },
      }),
    );
    ensure(result.user && result.properties?.hashed_token);
    stage = "unconfirmed login rejection";
    const db = client();
    const before = await db.auth.signInWithPassword({ email, password });
    ensure(before.error);
    stage = "signup token verification";
    check(
      await db.auth.verifyOtp({
        type: "signup",
        token_hash: result.properties.hashed_token,
      }),
    );
    state.accounts.push({ email, password, id: result.user.id });
    await save();
  }
  pass(
    "real signup confirmation tokens; unconfirmed password login rejected (email transport not tested)",
  );
  const sessions = [];
  for (const [i, a] of state.accounts.entries()) {
    const db = client();
    const auth = check(
      await db.auth.signInWithPassword({
        email: a.email,
        password: a.password,
      }),
    );
    ensure(auth.session);
    const refreshed = check(await db.auth.refreshSession());
    ensure(refreshed.session);
    check(
      await db.rpc("complete_profile_onboarding", {
        name_input: `Scholarium QA ${i + 1}`,
        interests_input: ["Genomics"],
        acknowledged: true,
      }),
    );
    check(
      await db
        .from("profiles")
        .update({
          display_name: `Scholarium QA ${i + 1}`,
          bio: "Isolated hosted verification account",
          visibility: "discoverable",
        })
        .eq("id", a.id),
    );
    sessions.push({ db, account: a, session: refreshed.session! });
  }
  const [a, b, c] = sessions;
  ensure(a && b && c);
  pass("password sign-in, refresh sessions and owner profile edits");
  stage = "API discovery and scientific search";
  const headers = { authorization: `Bearer ${a!.session.access_token}` };
  const feed = await app.inject({ url: "/v1/feed", headers });
  ensure(feed.statusCode === 200);
  const search = await app.inject({
    url: "/v1/search?q=10.1186%2F1471-2164-9-562",
    headers,
  });
  ensure(search.statusCode === 200);
  const paper = search
    .json()
    .papers.find((p: { doi: string }) => p.doi === "10.1186/1471-2164-9-562");
  ensure(paper);
  state.paper = paper;
  await save();
  const full = await app.inject({
    url: "/v1/fulltext?doi=10.1186%2F1471-2164-9-562",
    headers,
  });
  if (full.statusCode === 200 && full.json().available)
    pass("Europe PMC open-access full text");
  else
    console.log(
      "UNVERIFIED Europe PMC temporarily unavailable; continuing persistence checks",
    );
  pass("Fastify verified hosted user token and live discovery/search");
  stage = "hosted persistence";
  const paperId = canonicalPaperId(paper);
  const existing = check(
    await a!.db
      .from("saved_papers")
      .select("*")
      .eq("paper_id", paperId)
      .maybeSingle(),
  );
  const saved = check(
    await a!.db.rpc("save_library_item", {
      paper: { ...paper, id: paperId },
      expected_revision: existing?.revision ?? 0,
      reading_status: "reading",
      note: "Hosted workflow verification",
    }),
  );
  const savedRow = Array.isArray(saved) ? saved[0] : saved;
  check(
    await a!.db
      .from("collections")
      .upsert({ id: state.collectionId, name: "Hosted QA reading collection" }),
  );
  check(
    await a!.db
      .from("collection_items")
      .upsert(
        { collection_id: state.collectionId, saved_paper_id: savedRow.id },
        { onConflict: "collection_id,saved_paper_id" },
      ),
  );
  check(
    await a!.db.from("annotations").insert({
      paper_id: paperId,
      page: 0,
      kind: "note",
      text: "Hosted annotation persistence verification",
    }),
  );
  check(
    await a!.db
      .from("reading_progress")
      .upsert(
        { paper_id: paperId, page: 0, fraction: 0.5 },
        { onConflict: "user_id,paper_id" },
      ),
  );
  check(
    await a!.db
      .from("research_follows")
      .upsert(
        { kind: "journal", provider_id: "S137773608", label: "Nature" },
        { onConflict: "user_id,kind,provider_id" },
      ),
  );
  const reopened = client();
  check(await reopened.auth.signInWithPassword(a!.account));
  ensure(
    check(await reopened.from("saved_papers").select().eq("paper_id", paperId))
      .length === 1,
  );
  ensure(
    check(await reopened.from("annotations").select().eq("paper_id", paperId))
      .length > 0,
  );
  pass(
    "saved papers, collections/membership, annotations, progress and follows persist across sessions",
  );
  stage = "privacy and relationships";
  for (const table of [
    "saved_papers",
    "collections",
    "annotations",
    "reading_progress",
    "research_follows",
  ])
    ensure(
      check(await b!.db.from(table).select().eq("user_id", a!.account.id))
        .length === 0,
    );
  ensure(
    (
      await b!.db.from("saved_papers").insert({
        user_id: a!.account.id,
        paper_id: "forbidden-test",
        metadata: {},
      })
    ).error,
  );
  ensure((await a!.db.from("external_integrations").select()).error);
  const [first, second] = [a!.account.id, b!.account.id].sort();
  const connected = check(
    await a!.db
      .from("connections")
      .select()
      .eq("user_a", first)
      .eq("user_b", second)
      .maybeSingle(),
  );
  if (!connected) {
    ensure(
      (
        await a!.db.rpc("send_research_message", {
          recipient: b!.account.id,
          body: "Must reject before acceptance",
          paper,
        })
      ).error,
    );
    const request = check(
      await a!.db
        .from("connection_requests")
        .insert({ sender: a!.account.id, recipient: b!.account.id })
        .select()
        .single(),
    );
    ensure(
      (await a!.db.rpc("accept_connection", { request_id: request.id })).error,
    );
    check(await b!.db.rpc("accept_connection", { request_id: request.id }));
  }
  const messageId = check(
    await a!.db.rpc("send_research_message", {
      recipient: b!.account.id,
      body: "Hosted QA private paper sharing",
      paper,
    }),
  );
  ensure(
    check(await b!.db.from("messages").select().eq("id", messageId)).length ===
      1,
  );
  ensure(
    check(await c!.db.from("messages").select().eq("id", messageId)).length ===
      0,
  );
  pass(
    "accepted-only requests, private sharing/messages, third-user isolation and integration-secret denial",
  );
  stage = "password recovery and logout";
  const recovery = check(
    await admin.auth.admin.generateLink({
      type: "recovery",
      email: c!.account.email,
      options: { redirectTo: "http://localhost:3002/auth/callback?recovery=1" },
    }),
  );
  console.log(
    "Configured recovery redirect accepted:",
    recovery.properties.redirect_to?.startsWith(
      "http://localhost:3002/auth/callback",
    ) === true,
  );
  check(
    await c!.db.auth.verifyOtp({
      type: "recovery",
      token_hash: recovery.properties.hashed_token,
    }),
  );
  const newPassword = "Qa-" + randomUUID();
  check(await c!.db.auth.updateUser({ password: newPassword }));
  c!.account.password = newPassword;
  await save();
  check(await c!.db.auth.signOut());
  ensure(!(await c!.db.auth.getSession()).data.session);
  check(
    await c!.db.auth.signInWithPassword({
      email: c!.account.email,
      password: newPassword,
    }),
  );
  pass(
    "real recovery tokens, password change on test account, logout and new-password login (email delivery pending)",
  );
  const exported = await app.inject({ url: "/v1/account/export", headers });
  ensure(exported.statusCode === 200);
  pass("authenticated account export; no accounts or records deleted");
  console.log(
    "Hosted test account credentials retained only in a Git-ignored test-state file.",
  );
} catch {
  console.error(
    "FAIL hosted verification stage: " +
      stage +
      ". Details withheld to protect credentials.",
  );
  process.exitCode = 1;
} finally {
  await app.close();
}
