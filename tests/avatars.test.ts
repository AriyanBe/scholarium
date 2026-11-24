import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { portraits, isAvatarId } from "../packages/shared-types/src/avatars.js";
import { buildApp } from "./api-harness.js";

test("portrait catalog has 25 unique local 192px illustrations", async () => {
  assert.equal(new Set(portraits.map(([id]) => id)).size, 25);
  for (const [id] of portraits) {
    const file = await sharp(
      "apps/research/public/avatars/" + id + ".webp",
    ).metadata();
    assert.deepEqual(
      [file.format, file.width, file.height],
      ["webp", 192, 192],
    );
    assert.ok(isAvatarId(id));
  }
});

test("avatar writes require a verified owner and only accept catalog IDs or initials", async (t) => {
  const owner = "11111111-1111-4111-8111-111111111111";
  const url = "https://profile.example.test";
  for (const [key, value] of Object.entries({
    SUPABASE_URL: url,
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_profile_fixture",
    SUPABASE_SECRET_KEY: "sb_secret_profile_fixture",
  })) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
  }
  const writes: unknown[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (path === "/auth/v1/user") return Response.json({ id: owner });
      if (path.endsWith("/profile_onboarding_status"))
        return Response.json({
          complete: true,
          displayName: "Ada",
          interests: ["Physics"],
        });
      assert.equal(path, "/auth/v1/admin/users/" + owner);
      const body = JSON.parse(String(init?.body));
      writes.push(body.app_metadata);
      return Response.json({ id: owner, app_metadata: body.app_metadata });
    },
  );
  const app = await buildApp([]);
  t.after(() => app.close());
  const save = (payload: object, authorized = true) =>
    app.inject({
      method: "POST",
      url: "/v1/account/avatar",
      headers: authorized ? { authorization: "Bearer fixture" } : {},
      payload,
    });
  assert.equal((await save({ avatar: "curie" }, false)).statusCode, 401);
  for (const payload of [
    { avatar: "unknown" },
    { avatar: "curie", userId: "someone-else" },
    { avatar: "https://example.test/image" },
    { avatar: 2 },
  ])
    assert.equal((await save(payload)).statusCode, 400);
  for (const avatar of ["curie", null])
    assert.equal((await save({ avatar })).statusCode, 200);
  assert.deepEqual(writes, [
    { scientist_avatar: "curie" },
    { scientist_avatar: null },
  ]);
});
