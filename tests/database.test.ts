import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("PostgreSQL migrations enforce cross-user isolation and accepted-only sharing", async () => {
  const db = new PGlite();
  const alice = "11111111-1111-4111-8111-111111111111",
    bob = "22222222-2222-4222-8222-222222222222",
    eve = "33333333-3333-4333-8333-333333333333";
  try {
    // Match the relevant Supabase auth contract. pgcrypto is unnecessary here:
    // PostgreSQL itself provides gen_random_uuid; production migration is unchanged.
    await db.exec(
      `create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth,public to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;`,
    );
    for (const file of (await readdir("supabase/migrations")).sort())
      await db.exec(
        (await readFile("supabase/migrations/" + file, "utf8")).replace(
          "create extension if not exists pgcrypto;",
          "",
        ),
      );
    await db.query("insert into auth.users(id) values($1),($2),($3)", [
      alice,
      bob,
      eve,
    ]);
    const as = async (user: string) => {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        user,
      ]);
      await db.exec("set role authenticated");
    };
    await as(alice);
    await db.exec(
      `update profiles set display_name='Alice',visibility='discoverable' where id=auth.uid();`,
    );
    await db.query(
      `insert into saved_papers(user_id,paper_id,metadata,note) values($1,'fixture-a','{}','private')`,
      [alice],
    );
    const aCollection = await db.query<{ id: string }>(
      `insert into collections(name) values('Alice private') returning id`,
    );
    await assert.rejects(
      db.query(
        "insert into saved_papers(user_id,paper_id,metadata) values($1,'evil','{}')",
        [bob],
      ),
      /row-level security/,
    );
    await assert.rejects(
      db.exec("select * from external_integrations"),
      /permission denied/,
    );
    await as(bob);
    assert.equal(
      (await db.exec("select * from saved_papers"))[0]!.rows.length,
      0,
    );
    assert.equal(
      (await db.exec("select * from collections"))[0]!.rows.length,
      0,
    );
    await db.exec(
      `update profiles set display_name='Bob',visibility='discoverable' where id=auth.uid();`,
    );
    const bSaved = await db.query<{ id: string }>(
      `insert into saved_papers(paper_id,metadata) values('fixture-b','{}') returning id`,
    );
    await assert.rejects(
      db.query(
        "insert into collection_items(collection_id,saved_paper_id) values($1,$2)",
        [aCollection.rows[0]!.id, bSaved.rows[0]!.id],
      ),
      /foreign key/,
    );
    await assert.rejects(
      db.query("select send_message($1,'hello')", [alice]),
      /Accepted connection required/,
    );
    const request = await db.query<{ id: string }>(
      "insert into connection_requests(sender,recipient) values($1,$2) returning id",
      [bob, alice],
    );
    await assert.rejects(
      db.query("select accept_connection($1)", [request.rows[0]!.id]),
      /Request unavailable/,
    );
    await as(alice);
    await db.query("select accept_connection($1)", [request.rows[0]!.id]);
    await db.query("select send_message($1,'Private message')", [bob]);
    await db.query("select send_research_message($1,$2,$3::jsonb)", [
      bob,
      "Read this reference",
      JSON.stringify({
        id: "fixture-shared",
        title: "Synthetic test reference",
        authors: [],
        sources: [],
      }),
    ]);
    await db.query(
      "insert into annotations(paper_id,page,kind,text,bounds) values('fixture-a',0,'highlight','Selected text','{\"quote\":\"Selected text\",\"document\":\"abstract\"}')",
    );
    await db.query(
      "insert into reading_progress(paper_id,page,fraction) values('fixture-a',2,0.3)",
    );
    await db.query(
      "insert into research_follows(kind,provider_id,label) values('author','A123','Fixture author')",
    );
    await as(bob);
    assert.equal((await db.exec("select * from messages"))[0]!.rows.length, 2);
    assert.equal(
      (await db.exec("select * from annotations"))[0]!.rows.length,
      0,
    );
    assert.equal(
      (await db.exec("select * from reading_progress"))[0]!.rows.length,
      0,
    );
    assert.equal(
      (await db.exec("select * from research_follows"))[0]!.rows.length,
      0,
    );
    await assert.rejects(
      db.query(
        "insert into research_follows(user_id,kind,provider_id,label) values($1,'author','A123','Injected')",
        [alice],
      ),
      /row-level security/,
    );
    await as(eve);
    await assert.rejects(
      db.query("select send_research_message($1,$2,$3::jsonb)", [
        alice,
        "Unaccepted share",
        JSON.stringify({ id: "fixture", title: "Test" }),
      ]),
      /Accepted connection required/,
    );
    assert.equal((await db.exec("select * from messages"))[0]!.rows.length, 0);
    assert.equal(
      (await db.exec("select * from connections"))[0]!.rows.length,
      0,
    );
    const leaked = await db.query<{ connected: boolean }>(
      "select connected($1,$2)",
      [alice, bob],
    );
    assert.equal(leaked.rows[0]!.connected, false);
    await as(alice);
    assert.equal(
      (
        await db.exec("select * from annotations where paper_id='fixture-a'")
      )[0]!.rows.length,
      1,
    );
    assert.equal(
      (
        await db.exec(
          "select * from reading_progress where paper_id='fixture-a'",
        )
      )[0]!.rows.length,
      1,
    );
    await assert.rejects(
      db.exec(
        "insert into reading_progress(paper_id,page,fraction) values('invalid',1,1.5)",
      ),
      /check constraint/,
    );
    await assert.rejects(
      db.exec(
        "insert into research_follows(kind,provider_id,label) values('author','S123','Wrong type')",
      ),
      /check constraint/,
    );
    await db.query("insert into blocks(blocked_id) values($1)", [bob]);
    await as(bob);
    await assert.rejects(
      db.query("select send_message($1,'blocked')", [alice]),
      /Accepted connection required/,
    );
    assert.equal((await db.exec("select * from messages"))[0]!.rows.length, 0);
    await as(alice);
    await assert.rejects(
      db.exec("update saved_papers set revision=99"),
      /Revision must match/,
    );
    await db.exec("update saved_papers set note='Updated',revision=1");
    assert.equal(
      (
        await db.query<{ revision: number }>(
          "select revision from saved_papers",
        )
      ).rows[0]!.revision,
      2,
    );
    const payload = JSON.stringify({ id: "fixture-a", title: "Fixture" });
    await assert.rejects(
      db.query(
        "select save_library_item($1::jsonb,1,'reading','{}','Stale edit')",
        [payload],
      ),
      /Library conflict/,
    );
    await db.query(
      "select save_library_item($1::jsonb,2,'reading','{}','Current edit')",
      [payload],
    );
    assert.equal(
      (await db.query<{ note: string }>("select note from saved_papers"))
        .rows[0]!.note,
      "Current edit",
    );
    await db.exec("reset role");
    await db.query("delete from auth.users where id=$1", [alice]);
    assert.equal(
      (await db.query("select * from saved_papers where user_id=$1", [alice]))
        .rows.length,
      0,
    );
  } finally {
    await db.close();
  }
});
