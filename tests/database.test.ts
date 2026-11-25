import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { libraryRestoreArgs, prepareBackup } from "../packages/shared-types/src/library-backup.js";

test("PostgreSQL migrations enforce cross-user isolation and accepted-only sharing", async () => {
  const db = new PGlite();
  const alice = "11111111-1111-4111-8111-111111111111",
    bob = "22222222-2222-4222-8222-222222222222",
    eve = "33333333-3333-4333-8333-333333333333";
  const legacyReady = "44444444-4444-4444-8444-444444444444";
  const legacyPartial = "55555555-5555-4555-8555-555555555555";
  try {
    // Match the relevant Supabase auth contract. pgcrypto is unnecessary here:
    // PostgreSQL itself provides gen_random_uuid; production migration is unchanged.
    await db.exec(
      `create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth,public to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;`,
    );
    // Include legacy Supabase defaults, which previously hid privilege gaps.
    await db.exec(`alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      alter default privileges in schema public grant all on functions to anon,authenticated,service_role;`);
    for (const file of (await readdir("supabase/migrations")).sort()) {
      if (file.endsWith("_profile_onboarding.sql")) {
        await db.query("insert into auth.users(id) values($1),($2)", [
          legacyReady,
          legacyPartial,
        ]);
        await db.query(
          "update profiles set display_name='Existing Researcher',bio='Preserved biography' where id in ($1,$2)",
          [legacyReady, legacyPartial],
        );
        await db.query(
          "update user_preferences set interests=array['Genomics'] where user_id=$1",
          [legacyReady],
        );
      }
      await db.exec(
        (await readFile("supabase/migrations/" + file, "utf8")).replace(
          "create extension if not exists pgcrypto with schema extensions;",
          "",
        ),
      );
    }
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
    const completion = async () =>
      (
        await db.query<{
          status: {
            complete: boolean;
            displayName: string;
            interests: string[];
          };
        }>("select profile_onboarding_status() as status")
      ).rows[0]!.status;
    await as(alice);
    await db.exec("update profiles set username='Ada_Test' where id=auth.uid()");
    // Exercise the same role and predicates used by the hosted availability endpoint.
    const available = async (candidate: string) => {
      await db.exec("reset role; set role service_role");
      const rows = await db.query("select id from profiles where lower(username)=lower($1) and id<>$2 limit 1", [candidate, alice]);
      return rows.rows.length === 0;
    };
    assert.equal(await available("second-name"), true);
    await assert.rejects(db.exec("select bio from profiles"), /permission denied/i);
    await as(alice);
    await db.exec("update profiles set username='second-name' where id=auth.uid()");
    assert.equal(await available("Ada_Test"), true);
    await as(alice);
    await db.exec("update profiles set username='Ada_Test' where id=auth.uid()");
    await as(bob);
    await assert.rejects(db.exec("update profiles set username='ada_test' where id=auth.uid()"), /unique|duplicate/i);
    await assert.rejects(db.exec("update profiles set username='ADMIN' where id=auth.uid()"), /check/i);
    await as(legacyReady);
    assert.equal((await completion()).complete, true);
    await as(legacyPartial);
    assert.deepEqual(await completion(), {
      complete: false,
      displayName: "Existing Researcher",
      interests: [],
    });
    await db.exec(
      "select complete_profile_onboarding('Existing Researcher',array['Biology'],true)",
    );
    assert.equal(
      (
        await db.query<{ bio: string }>(
          "select bio from profiles where id=auth.uid()",
        )
      ).rows[0]!.bio,
      "Preserved biography",
    );
    await as(alice);
    assert.deepEqual(await completion(), {
      complete: false,
      displayName: "",
      interests: [],
    });
    await assert.rejects(
      db.exec(
        "insert into saved_papers(paper_id,metadata) values('blocked','{}')",
      ),
      /row-level security/,
    );
    await assert.rejects(
      db.exec("select pending_project_invitations()"),
      /Complete your Researcher profile/,
    );
    await assert.rejects(
      db.exec("select researcher_private.pending_project_invitations()"),
      /permission denied/,
    );
    await assert.rejects(
      db.exec(
        "select complete_profile_onboarding('Alice',array['Biology'],false)",
      ),
      /Invalid profile/,
    );
    await db.exec(
      "update profiles set display_name='Direct write' where id=auth.uid(); update user_preferences set interests=array['Biology'] where user_id=auth.uid()",
    );
    assert.equal((await completion()).complete, false);
    await db.exec(
      "select complete_profile_onboarding('  Alice   Smith  ',array[' Biology ','biology',''],true)",
    );
    await db.exec(
      "select complete_profile_onboarding('  Alice   Smith  ',array[' Biology ','biology',''],true)",
    );
    assert.deepEqual(await completion(), {
      complete: true,
      displayName: "Alice Smith",
      interests: ["Biology"],
    });
    await db.exec("reset role");
    await db.query("delete from public.profiles where id=$1", [eve]);
    await as(eve);
    assert.deepEqual(await completion(), {
      complete: false,
      displayName: "",
      interests: [],
    });
    await db.exec(
      "select complete_profile_onboarding('Eve',array['Biology'],true)",
    );
    assert.equal((await completion()).complete, true);
    await as(bob);
    await db.exec(
      "select complete_profile_onboarding('Bob',array['Biology'],true)",
    );
    await as(alice);
    await assert.rejects(db.exec("truncate saved_papers"), /permission denied/);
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
    const project = (
      await db.query<{ id: string }>(
        "insert into research_projects(title) values('Private evidence review') returning id",
      )
    ).rows[0]!.id;
    await assert.rejects(
      db.query(
        "insert into project_entries(project_id,kind,saved_paper_id) values($1,'paper',$2)",
        [project, bSaved.rows[0]!.id],
      ),
      /foreign key/,
    );
    await db.query(
      "insert into project_entries(project_id,kind,title,due_date,done) values($1,'milestone','Finish screening','2026-12-01',true)",
      [project],
    );
    const snapshot = JSON.stringify({
      version: 1,
      kind: "graph",
      view: {
        root: "W1",
        nodes: [{ id: "W1", kind: "paper", label: "Seed" }],
        edges: [],
      },
    });
    await db.query(
      "insert into project_entries(project_id,kind,title,body) values($1,'graph','Citation snapshot',$2)",
      [project, snapshot],
    );
    await assert.rejects(
      db.query(
        "insert into project_entries(project_id,kind,title,body) values($1,'comparison','Wrong kind',$2)",
        [project, snapshot],
      ),
      /check constraint/,
    );
    const copy = (
      await db.query<{ id: string }>(
        "select duplicate_research_project($1) as id",
        [project],
      )
    ).rows[0]!.id;
    assert.deepEqual(
      (
        await db.query(
          "select title, done from project_entries where project_id=$1 and kind='milestone'",
          [copy],
        )
      ).rows,
      [{ title: "Finish screening", done: false }],
    );
    assert.deepEqual(
      (
        await db.query(
          "select body from project_entries where project_id=$1 and kind='graph'",
          [copy],
        )
      ).rows,
      [{ body: snapshot }],
    );
    assert.equal(
      (
        await db.query(
          "update research_projects set archived=true where id=$1 and revision=1 returning revision",
          [project],
        )
      ).rows.length,
      1,
    );
    assert.equal(
      (
        await db.query(
          "update research_projects set title='stale' where id=$1 and revision=1 returning id",
          [project],
        )
      ).rows.length,
      0,
    );
    await as(bob);
    assert.equal(
      (
        await db.query("select id from research_projects where id=$1", [
          project,
        ])
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query("select id from project_entries where project_id=$1", [
          project,
        ])
      ).rows.length,
      0,
    );
    await assert.rejects(
      db.query("select duplicate_research_project($1)", [project]),
      /Project unavailable/,
    );
    await assert.rejects(
      db.query(
        "insert into project_entries(project_id,kind,title) values($1,'note','forged entry')",
        [project],
      ),
      /foreign key/,
    );
    await assert.rejects(
      db.query(
        "insert into project_entries(project_id,kind,title,body) values($1,'graph','Foreign snapshot',$2)",
        [project, snapshot],
      ),
      /foreign key/,
    );
    await as(alice);
    await db.query("select accept_connection($1)", [request.rows[0]!.id]);
    const team = (
      await db.query<{ id: string }>(
        "insert into research_projects(title) values('Team review') returning id",
      )
    ).rows[0]!.id;
    const highlight = (
      await db.query<{ id: string }>(
        `insert into annotations(paper_id,page,kind,text,bounds)
       values('doi:10.1234/team',3,'highlight','A short scholarly excerpt','{"document":"pdf-version"}') returning id`,
      )
    ).rows[0]!.id;
    await assert.rejects(
      db.query("select manage_project_member($1,$2,'viewer')", [team, eve]),
      /accepted connection/,
    );
    await db.query("select manage_project_member($1,$2,'viewer')", [team, bob]);
    const shared = (
      await db.query<{ id: string }>(
        "select share_project_highlight($1,$2,'Review this finding.') as id",
        [team, highlight],
      )
    ).rows[0]!.id;
    await as(bob);
    assert.equal(
      (await db.exec("select * from pending_project_invitations()"))[0]!.rows
        .length,
      1,
    );
    assert.equal(
      (
        await db.query("select id from project_shared_items where id=$1", [
          shared,
        ])
      ).rows.length,
      0,
    );
    await db.query("select respond_to_project($1,true)", [team]);
    assert.deepEqual(
      (
        await db.query(
          "select page, document_id, excerpt from project_shared_items where id=$1",
          [shared],
        )
      ).rows,
      [
        {
          page: 3,
          document_id: "pdf-version",
          excerpt: "A short scholarly excerpt",
        },
      ],
    );
    await assert.rejects(
      db.query(
        "insert into project_highlight_comments(project_id,item_id,body) values($1,$2,'Viewer write')",
        [team, shared],
      ),
      /row-level security/,
    );
    await assert.rejects(
      db.query("select manage_project_member($1,$2,'editor')", [team, bob]),
      /membership unavailable/,
    );
    await as(alice);
    await db.query("select manage_project_member($1,$2,'editor')", [team, bob]);
    await as(bob);
    await assert.rejects(
      db.query("select share_project_highlight($1,$2)", [team, highlight]),
      /Highlight unavailable/,
    );
    await db.query(
      "insert into project_highlight_comments(project_id,item_id,body) values($1,$2,'Editor comment')",
      [team, shared],
    );
    await as(eve);
    assert.equal(
      (
        await db.query("select id from project_shared_items where id=$1", [
          shared,
        ])
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "select id from project_highlight_comments where item_id=$1",
          [shared],
        )
      ).rows.length,
      0,
    );
    await as(alice);
    await db.query("delete from project_shared_items where id=$1", [shared]);
    await as(bob);
    assert.equal(
      (
        await db.query(
          "select id from project_highlight_comments where item_id=$1",
          [shared],
        )
      ).rows.length,
      0,
    );
    await as(alice);
    await db.query("select manage_project_member($1,$2,'remove')", [team, bob]);
    await as(bob);
    assert.equal(
      (await db.query("select id from research_projects where id=$1", [team]))
        .rows.length,
      0,
    );
    await as(alice);
    await db.query("select manage_project_member($1,$2,'editor')", [team, bob]);
    await as(bob);
    await db.query("select respond_to_project($1,true)", [team]);
    await as(alice);
    await db.query("select transfer_research_project($1,$2,1)", [team, bob]);
    assert.equal(
      (await db.query("select id from research_projects where id=$1", [team]))
        .rows.length,
      0,
    );
    await as(bob);
    assert.deepEqual(
      (
        await db.query("select user_id from research_projects where id=$1", [
          team,
        ])
      ).rows,
      [{ user_id: bob }],
    );
    await as(alice);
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
    await db.exec(
      "update user_preferences set history_enabled=true, notifications_enabled=true",
    );
    await db.exec(`select save_reading_session('fixture-a','{"mode":"pdf","page":4,"pdf_zoom":1.75,"full_scroll":0.42,"opened":true}',now());
      select save_reading_session('fixture-a','{"page":1}',now()-interval '1 second');`);
    const session = (
      await db.query(
        "select page,mode,pdf_zoom::float8 as zoom,full_scroll::float8 as scroll,last_opened_at is not null as opened from reading_progress",
      )
    ).rows[0];
    assert.deepEqual(session, {
      page: 4,
      mode: "pdf",
      zoom: 1.75,
      scroll: 0.42,
      opened: true,
    });
    const restore = {
      manifest: { format: "scholarium-library", version: 1, exportedAt: new Date().toISOString() },
      user_preferences: null,
      saved_papers: [
        {
          id: "a134d188-b7dd-4781-a971-68f7dc195127",
          paper_id: "doi:10.1234/restore",
          metadata: {
            id: "doi:10.1234/restore", title: "Restore fixture", doi: "10.1234/restore",
            pmid: null, published: null, authors: [], kind: "article", openAccess: false, sources: [],
          },
          status: "reading",
          favorite: false,
          tags: [],
          note: "Backed up",
        },
      ],
      collections: [
        { id: aCollection.rows[0]!.id, name: "Alice private", parent_id: null },
      ],
      collection_items: [
        {
          collection_id: aCollection.rows[0]!.id,
          saved_paper_id: "a134d188-b7dd-4781-a971-68f7dc195127",
        },
      ],
      annotations: [
        {
          id: "a134d188-b7dd-4781-a971-68f7dc195128",
          paper_id: "doi:10.1234/restore",
          page: 1,
          kind: "note",
          text: "Restored",
          bounds: null,
        },
      ],
      reading_progress: [
        {
          paper_id: "doi:10.1234/restore",
          paper: null,
          page: 1,
          mode: "pdf",
          fraction: 0.4,
          pdf_zoom: 1.2,
          full_scroll: 0,
          completed: false,
          last_opened_at: null,
          updated_at: new Date().toISOString(),
        },
      ],
    };
    const apply = async () =>
      (
        await db.query<{ result: unknown }>(
          "select restore_library_backup($1::jsonb) as result",
          [JSON.stringify(libraryRestoreArgs(prepareBackup(restore)).backup)],
        )
      ).rows[0]?.result;
    assert.deepEqual(await apply(), { added: 1, duplicates: 0 });
    await db.exec(
      "update saved_papers set note='Keep my edit' where paper_id='doi:10.1234/restore'",
    );
    assert.deepEqual(await apply(), { added: 0, duplicates: 1 });
    assert.equal(
      (
        await db.query<{ note: string }>(
          "select note from saved_papers where paper_id='doi:10.1234/restore'",
        )
      ).rows[0]?.note,
      "Keep my edit",
    );
    assert.equal(
      (
        await db.query(
          "select * from collection_items where collection_id=$1",
          [aCollection.rows[0]!.id],
        )
      ).rows.length,
      1,
    );
    await assert.rejects(
      db.query(
        "select queue_paper_notification($1,array['pmid:42'],'{}','test')",
        [alice],
      ),
      /permission denied/,
    );
    await db.exec("reset role; set role service_role");
    const notify = async (keys: string[]) =>
      (
        await db.query<{ sent: boolean }>(
          "select queue_paper_notification($1,$2::text[],'{}','Test') as sent",
          [alice, keys],
        )
      ).rows[0]?.sent;
    assert.equal(await notify(["pmid:42"]), true);
    assert.equal(await notify(["doi:10.1234/a", "pmid:42"]), false);
    assert.equal(await notify(["doi:10.1234/a"]), false);
    await as(bob);
    assert.equal(
      (
        await db.query(
          "select * from reading_progress where paper_id='fixture-a'",
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (await db.query("select * from notifications")).rows.length,
      0,
    );
    assert.equal(
      (await db.query("update notifications set read_at=now() returning id"))
        .rows.length,
      0,
    );
    const bobRestore = await apply();
    assert.deepEqual(bobRestore, { added: 1, duplicates: 0 });
    assert.deepEqual(await apply(), { added: 0, duplicates: 1 });
    assert.equal(
      (
        await db.query("select * from collections where id=$1", [
          aCollection.rows[0]!.id,
        ])
      ).rows.length,
      0,
    );
    await as(alice);
    assert.equal(
      (await db.query("update notifications set read_at=now() returning id"))
        .rows.length,
      1,
    );
    await assert.rejects(
      db.exec("update notifications set payload='{}'"),
      /permission denied/,
    );
    await assert.rejects(
      db.exec("select * from monitored_publications()"),
      /permission denied/,
    );
    await db.exec(
      "update user_preferences set citation_alerts=true where user_id=auth.uid()",
    );
    await db.exec("reset role; set role service_role");
    await assert.rejects(
      db.exec("select metadata from saved_papers"),
      /permission denied/,
    );
    const monitor = await db.exec(
      "select doi, citations, notices from monitored_publications()",
    );
    assert.deepEqual(monitor[0]!.rows, [
      { doi: "10.1234/restore", citations: true, notices: false },
    ]);
    const queue = async (key: string, type: string) =>
      (
        await db.query<{ sent: boolean }>(
          "select queue_publication_alert($1,'10.1234/restore',$2,$3::jsonb) as sent",
          [alice, key, JSON.stringify({ type })],
        )
      ).rows[0]!.sent;
    assert.equal(await queue("fixture-citation", "citation"), true);
    assert.equal(await queue("fixture-citation", "citation"), false);
    assert.equal(await queue("fixture-retraction", "retraction"), false);
    await as(bob);
    assert.equal(
      (
        await db.exec(
          "select id from notifications where kind='publication_alert'",
        )
      )[0]!.rows.length,
      0,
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
