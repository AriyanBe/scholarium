import { accountUsername } from "../packages/shared-types/src/onboarding.js";
// Explicit local-only integration workflow. Never targets a hosted project.
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { buildApp } from "../services/api/src/app.js";
const config = JSON.parse(
  (await readFile(".env.supabase-test.json", "utf8")).replace(/^\uFEFF/, ""),
);
assert.equal(new URL(config.API_URL).hostname, "127.0.0.1");
if (process.argv.includes("--browser-account")) {
  for (const path of [".env", "apps/research/.env.local"]) {
    const existing = await readFile(path, "utf8").catch(() => "");
    if (existing && !existing.includes(`SUPABASE_URL=${config.API_URL}\n`))
      throw Error(`Refusing to overwrite non-local configuration: ${path}`);
  }
}
process.env.SUPABASE_URL = config.API_URL;
process.env.SUPABASE_ANON_KEY = config.ANON_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = config.SERVICE_ROLE_KEY;
const admin = createClient(config.API_URL, config.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const users: string[] = [];
const check = <T>(r: { data: T; error: unknown }) => {
  if (r.error) throw r.error;
  return r.data;
};
const password = "Local-test-" + randomUUID();
const app = await buildApp();
try {
  const accounts = [];
  for (const label of ["alice", "bob", "eve"]) {
    const email = `web-${label}-${randomUUID()}@example.test`;
    const { user } = check(
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      }),
    );
    assert.ok(user);
    users.push(user.id);
    const db = createClient(config.API_URL, config.ANON_KEY, {
      auth: { persistSession: false },
    });
    const auth = check(await db.auth.signInWithPassword({ email, password }));
    assert.ok(auth.session);
    check(
      await db.rpc("complete_profile_onboarding", {
        name_input: `Local test ${label}`,
        interests_input: ["Genomics"],
        acknowledged: true,
      }),
    );
    check(
      await db
        .from("profiles")
        .update({
          display_name: `Local test ${label}`,
          visibility: "discoverable",
        })
        .eq("id", user.id),
    );
    accounts.push({ db, user, session: auth.session, email });
  }
  const [alice, bob, eve] = accounts;
  assert.ok(alice && bob && eve);
  const search = await app.inject({
    method: "GET",
    url: "/v1/search?q=Tetrahymena&limit=3",
  });
  assert.equal(search.statusCode, 200);
  const paper = search.json().papers[0];
  assert.ok(paper?.title);
  const saved = check(
    await alice.db.rpc("save_library_item", { paper, expected_revision: 0 }),
  );
  assert.ok(saved.id);
  const collection = check(
    await alice.db
      .from("collections")
      .insert({ name: "Integration test collection" })
      .select()
      .single(),
  );
  check(
    await alice.db
      .from("collection_items")
      .insert({ collection_id: collection.id, saved_paper_id: saved.id }),
  );
  check(
    await alice.db.from("annotations").insert({
      paper_id: paper.id,
      page: 0,
      kind: "note",
      text: "Local integration test",
    }),
  );
  check(
    await alice.db
      .from("reading_progress")
      .upsert(
        { paper_id: paper.id, page: 0, fraction: 0.5 },
        { onConflict: "user_id,paper_id" },
      ),
  );
  check(
    await alice.db
      .from("research_follows")
      .insert({ kind: "journal", provider_id: "S137773608", label: "Nature" }),
  );
  assert.equal(check(await bob.db.from("saved_papers").select()).length, 0);
  assert.equal(check(await bob.db.from("annotations").select()).length, 0);
  assert.equal(check(await bob.db.from("research_follows").select()).length, 0);
  const request = check(
    await alice.db
      .from("connection_requests")
      .insert({ sender: alice.user.id, recipient: bob.user.id })
      .select()
      .single(),
  );
  check(await bob.db.rpc("accept_connection", { request_id: request.id }));
  check(
    await alice.db.rpc("send_research_message", {
      recipient: bob.user.id,
      body: "Local integration paper sharing test",
      paper,
    }),
  );
  assert.equal(check(await bob.db.from("messages").select()).length, 1);
  assert.equal(check(await eve.db.from("messages").select()).length, 0);
  check(await bob.db.from("blocks").insert({ blocked_id: alice.user.id }));
  assert.ok(
    (
      await alice.db.rpc("send_research_message", {
        recipient: bob.user.id,
        body: "Must fail",
        paper,
      })
    ).error,
  );
  const exported = await app.inject({
    method: "GET",
    url: "/v1/account/export",
    headers: { authorization: `Bearer ${alice.session.access_token}` },
  });
  assert.equal(exported.statusCode, 200);
  const removed = await app.inject({
    method: "DELETE",
    url: "/v1/account",
    headers: { authorization: `Bearer ${alice.session.access_token}` },
    payload: { confirmation: "DELETE", username: accountUsername(alice.user.id) },
  });
  assert.equal(removed.statusCode, 200);
  users.splice(users.indexOf(alice.user.id), 1);
  assert.equal(
    check(
      await alice.db.from("saved_papers").select().eq("user_id", alice.user.id),
    ).length,
    0,
  );
  console.log(
    "PASS: real Auth, live search, library/collection, annotations/progress, following, accepted sharing, third-user isolation, block enforcement, account export and deletion cascade",
  );
  if (process.argv.includes("--browser-account")) {
    await writeFile(
      ".env.browser-test.json",
      JSON.stringify({ email: eve.email, password, id: eve.user.id }),
    );
    users.splice(users.indexOf(eve.user.id), 1);
    await writeFile(
      "apps/research/.env.local",
      `NEXT_PUBLIC_SUPABASE_URL=${config.API_URL}\nNEXT_PUBLIC_SUPABASE_ANON_KEY=${config.ANON_KEY}\nNEXT_PUBLIC_SITE_URL=http://localhost:3000\nRESEARCH_API_URL=http://127.0.0.1:4000\n`,
    );
    await writeFile(
      ".env",
      `SUPABASE_URL=${config.API_URL}\nSUPABASE_ANON_KEY=${config.ANON_KEY}\nSUPABASE_SERVICE_ROLE_KEY=${config.SERVICE_ROLE_KEY}\nWEB_ORIGIN=http://localhost:3002\n`,
    );
    console.log(
      "Created isolated local browser test account; configuration is ignored by Git.",
    );
  }
} finally {
  for (const id of users) check(await admin.auth.admin.deleteUser(id));
  await app.close();
}
