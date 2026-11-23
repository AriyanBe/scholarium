// Opt-in hosted checks restricted to the previously created release QA accounts.
import "dotenv/config";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { supabasePublicConfig } from "../services/api/src/config.js";

const { url, key } = supabasePublicConfig();
assert(process.argv.includes("--run"));
assert.equal(url, "https://bqldjuamliwqbuzdgtil.supabase.co");
const state = JSON.parse(await readFile(".env.release-test.json", "utf8"));
assert.equal(state.project, url);
assert.equal(state.accounts.length, 3);
const clients = [];
for (const account of state.accounts) {
  assert.match(account.email, /^(?:scholarium|researcher)-qa-[0-9a-f-]+@example\.com$/);
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const result = await client.auth.signInWithPassword({
    email: account.email,
    password: account.password,
  });
  assert(!result.error, "QA sign-in failed");
  assert.equal(result.data.user?.id, account.id);
  clients.push(client);
}
const [owner, member, outsider] = clients;
function checked<T>(result: { data: T; error: unknown }): T {
  assert(!result.error, "Authorized operation failed (details suppressed)");
  return result.data;
}
const project = checked(
  await owner
    .from("research_projects")
    .insert({
      title: "Release QA collaboration",
      description: "Retained release verification fixture",
    })
    .select("id")
    .single(),
)!;
const visible = async (client: typeof owner) =>
  checked(
    await client.from("research_projects").select("id").eq("id", project.id),
  )!.length;
assert.equal(await visible(outsider), 0);
checked(
  await owner.rpc("manage_project_member", {
    project: project.id,
    person: state.accounts[1].id,
    requested_role: "viewer",
  }),
);
assert.equal(
  await visible(member),
  0,
  "Pending invitation must not grant access",
);
checked(
  await member.rpc("respond_to_project", { project: project.id, accept: true }),
);
assert.equal(await visible(member), 1);
const note = {
  project_id: project.id,
  kind: "note",
  title: "Release QA shared note",
  body: "Synthetic authorization fixture",
};
assert(
  (await member.from("project_shared_items").insert(note)).error,
  "Viewer write must fail",
);
assert(
  (
    await member.rpc("manage_project_member", {
      project: project.id,
      person: state.accounts[1].id,
      requested_role: "editor",
    })
  ).error,
  "Self escalation must fail",
);
checked(
  await owner.rpc("manage_project_member", {
    project: project.id,
    person: state.accounts[1].id,
    requested_role: "editor",
  }),
);
checked(await member.from("project_shared_items").insert(note));
assert.equal(
  checked(
    await outsider
      .from("project_shared_items")
      .select("id")
      .eq("project_id", project.id),
  )!.length,
  0,
);
// Downgrading the QA collaborator preserves all fixture data while verifying revocation of write access.
checked(
  await owner.rpc("manage_project_member", {
    project: project.id,
    person: state.accounts[1].id,
    requested_role: "viewer",
  }),
);
assert(
  (await member.from("project_shared_items").insert(note)).error,
  "Downgraded editor must lose write access",
);
console.log(
  "PASS hosted project invitation, pending isolation, viewer/editor permissions, denied escalation, third-user isolation, and write-permission revocation. QA records retained.",
);
for (const client of clients)
  checked(await client.auth.signOut({ scope: "local" }));
