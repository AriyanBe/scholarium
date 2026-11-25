import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { readFile } from "node:fs/promises";
import {
  accountDisplayName,
  onboardingInput,
  workspaceRedirect,
} from "../packages/shared-types/src/onboarding.js";
import {
  sidebarInitializer,
  sidebarPreference,
} from "../apps/research/lib/sidebar.js";
import { themeInitializer, themes } from "../apps/research/lib/theme.js";
import { buildApp } from "./api-harness.js";

test("onboarding legal links resolve on the active deployment origin", async () => {
  const page = await readFile("apps/research/app/(private)/onboarding/page.tsx", "utf8");
  const links = Array.from(page.matchAll(/<a\s+href="([^"]+)"/g), match => match[1]);
  assert.deepEqual(links, ["/terms", "/privacy"]);
  for (const origin of ["https://scholarium.app", "https://preview.example.test"]) {
    assert.deepEqual(links.map(link => new URL(link!, origin + "/onboarding").href),
      [origin + "/terms", origin + "/privacy"]);
  }
});

test("workspace guards direct links and keeps auth callbacks, recovery and sign-out free of loops", () => {
  for (const state of ["guest", "pending", "complete"] as const) {
    for (const path of ["/auth", "/auth/callback"])
      assert.equal(workspaceRedirect(path, state), null);
  }
  assert.equal(workspaceRedirect("/projects", "pending"), "/onboarding");
  assert.equal(workspaceRedirect("/author", "pending"), "/onboarding");
  assert.equal(workspaceRedirect("/onboarding", "pending"), null);
  assert.equal(workspaceRedirect("/onboarding", "complete"), "/workspace");
  assert.equal(workspaceRedirect("/", "complete"), null);
  assert.equal(workspaceRedirect("/onboarding", "guest"), "/auth");
  assert.equal(workspaceRedirect("/library", "guest"), "/auth");
});

test("profile fields normalize, enforce limits, and fall back to email only when needed", () => {
  const valid = {
    displayName: "  Jane   Smith ",
    interests: ["  Genomics ", "", "genomics", "  Cell   biology "],
    acknowledged: true,
  };
  assert.deepEqual(onboardingInput.parse(valid), {
    displayName: "Jane Smith",
    interests: ["Genomics", "Cell biology"],
    acknowledged: true,
  });
  for (const changes of [
    { displayName: "\t " },
    { displayName: "a".repeat(121) },
    { interests: [" "] },
    { interests: ["x".repeat(101)] },
    { acknowledged: false },
  ])
    assert.equal(
      onboardingInput.safeParse({ ...valid, ...changes }).success,
      false,
    );
  assert.equal(
    accountDisplayName(" Jane Smith ", "qa@example.test"),
    "Jane Smith",
  );
  assert.equal(accountDisplayName("  ", "qa@example.test"), "qa@example.test");
  assert.equal(accountDisplayName(null, null), "Your account");
});

test("sidebar and every theme respect stored preferences before hydration", () => {
  for (const theme of themes) {
    const dataset = {};
    const context = {
      document: { documentElement: { dataset } },
      localStorage: {
        getItem: (key: string) => (key.endsWith("theme") ? theme : "collapsed"),
      },
    };
    runInNewContext(themeInitializer + "\n" + sidebarInitializer, context);
    assert.deepEqual(dataset, { theme, sidebar: "collapsed" });
  }
  for (const value of [null, "unknown", "expanded"]) {
    const dataset = {};
    runInNewContext(sidebarInitializer, {
      document: { documentElement: { dataset } },
      localStorage: { getItem: () => value },
    });
    assert.deepEqual(dataset, {});
    assert.equal(sidebarPreference(value), "expanded");
  }
});

test("both sites, the install manifest and the iOS icon catalog ship Scholarium artwork", async () => {
  const masterWordmark = await readFile("apps/research/public/brand/scholarium.webp");
  for (const app of ["research", "web"]) {
    const root = "apps/" + app + "/app/";
    assert.deepEqual(await readFile("apps/" + app + "/public/brand/scholarium.webp"), masterWordmark);
    assert.equal((await readFile(root + "favicon.ico")).readUInt16LE(2), 1);
    assert.equal((await readFile(root + "icon.png")).readUInt32BE(16), 192);
    assert.equal(
      (await readFile(root + "apple-icon.png")).readUInt32BE(16),
      180,
    );
  }
  const manifest = await readFile("apps/research/app/manifest.ts", "utf8");
  assert.match(manifest, /short_name: "Scholarium"/);
  for (const size of [192, 512]) {
    const path = `/brand/scholarium-${size}.png`;
    assert.ok(manifest.includes(path));
    const png = await readFile("apps/research/public" + path);
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  const native = "apps/ios/Scholarium/";
  const catalog = native + "Assets.xcassets/AppIcon.appiconset/";
  const { images } = JSON.parse(await readFile(catalog + "Contents.json", "utf8"));
  const png = await readFile(catalog + images[0].filename);
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 1024);
  assert.match(await readFile(native + "Info.plist", "utf8"), /CFBundleDisplayName<\/key>\s*<string>Scholarium<\/string>/);
});

test("verified API identity can complete onboarding and retry safely, but protected routes fail closed", async () => {
  const prev = {
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_PUBLISHABLE_KEY,
    fetch: globalThis.fetch,
  };
  process.env.SUPABASE_URL = "https://backend.example.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_local_fixture";
  let status = { complete: false, displayName: "", interests: [] as string[] };
  let failSave = true;
  let missingMigration = true;
  let authOutage = false;
  const actor = "11111111-1111-4111-8111-111111111111";
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(String(url)).origin, "https://backend.example.test");
    const route = new URL(String(url)).pathname;
    assert.equal(
      new Headers(options?.headers).get("authorization"),
      "Bearer onboarding-test-token",
    );
    if (route === "/auth/v1/user")
      return authOutage
        ? Response.json({ msg: "private Auth details" }, { status: 503 })
        : Response.json({ id: actor });
    if (route.endsWith("/profile_onboarding_status"))
      return missingMigration
        ? Response.json(
            { code: "PGRST202", message: "private schema details" },
            { status: 404 },
          )
        : Response.json(status);
    if (route.endsWith("/profiles")) {
      assert.equal(new URL(String(url)).searchParams.get("id"),"eq."+actor);
      if(options?.method === "PATCH") {
        assert.deepEqual(JSON.parse(String(options.body)),{position:"Research scientist"});
        return Response.json({id:actor});
      }
      return Response.json([{position:"Visiting scholar"}]);
    }
    if (route.endsWith("/complete_profile_onboarding")) {
      const { name_input, interests_input, acknowledged } = JSON.parse(
        String(options?.body),
      );
      assert.equal(acknowledged, true);
      assert.deepEqual(interests_input, ["Biology"]);
      if (failSave)
        return Response.json(
          { message: "private database error" },
          { status: 500 },
        );
      status = {
        complete: true,
        displayName: name_input,
        interests: interests_input,
      };
      return new Response(null, { status: 204 });
    }
    throw Error("Unexpected database request");
  };
  const app = await buildApp([]);
  try {
    const headers = { authorization: "Bearer onboarding-test-token" };
    const protectedRequest = () =>
      app.inject({ url: "/v1/advanced-search?q=biology", headers });
    assert.equal((await app.inject("/v1/onboarding")).statusCode, 401);
    const failedCheck = await app.inject({ url: "/v1/onboarding", headers });
    assert.equal(failedCheck.statusCode, 503);
    assert.equal(failedCheck.json<{ code: string }>().code, "PROFILE_SCHEMA_UNAVAILABLE");
    assert.equal(failedCheck.headers["cache-control"], "private, no-store");
    assert.ok(!failedCheck.body.includes("private schema details"));
    assert.equal((await protectedRequest()).statusCode, 503);
    missingMigration = false;
    authOutage = true;
    const failedAuth = await app.inject({ url: "/v1/onboarding", headers });
    assert.equal(failedAuth.statusCode, 503);
    assert.equal(failedAuth.json<{ code: string }>().code, "AUTH_UNAVAILABLE");
    assert.ok(!failedAuth.body.includes("private Auth details"));
    authOutage = false;
    assert.equal((await protectedRequest()).statusCode, 403);
    assert.deepEqual(
      (await app.inject({ url: "/v1/onboarding", headers })).json(),
      {...status, position:"Visiting scholar"},
    );
    const save = {
      method: "POST" as const,
      url: "/v1/onboarding",
      headers,
      payload: {
        displayName: "  Test Researcher  ",
        position: "Research scientist",
        interests: [" Biology ", "biology"],
        acknowledged: true,
      },
    };
    assert.equal(
      (
        await app.inject({
          ...save,
          payload: { ...save.payload, acknowledged: false },
        })
      ).statusCode,
      400,
    );
    const failed = await app.inject(save);
    assert.equal(failed.statusCode, 503);
    assert.ok(!failed.body.includes("private database error"));
    assert.equal((await protectedRequest()).statusCode, 403);
    failSave = false;
    for (let i = 0; i < 2; i++)
      assert.deepEqual((await app.inject(save)).json(), {
        complete: true,
        displayName: "Test Researcher",
        interests: ["Biology"],
      });
    assert.equal((await protectedRequest()).statusCode, 200);
  } finally {
    await app.close();
    globalThis.fetch = prev.fetch;
    if (prev.url === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prev.url;
    if (prev.key === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = prev.key;
  }
});
