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
  let profileVisible = false;
  let identityReads = 0;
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
      if (path === "/rest/v1/profiles") {
        assert.equal(
          new Headers(init?.headers).get("authorization"),
          "Bearer fixture",
        );
        assert.equal(
          new URL(String(input)).searchParams.get("id"),
          "eq." + owner,
        );
        return Response.json(
          profileVisible ? [{ id: owner, orcid: null }] : [],
        );
      }
      assert.equal(path, "/auth/v1/admin/users/" + owner);
      if (init?.method === "GET") {
        identityReads++;
        return Response.json({
          id: owner,
          app_metadata: { scientist_avatar: "curie" },
          identities: [
            {
              provider: "custom:orcid",
              user_id: owner,
              id: "0000-0002-1825-0097",
            },
          ],
        });
      }
      const body = JSON.parse(String(init?.body));
      writes.push(body.app_metadata);
      return Response.json({ id: owner, app_metadata: body.app_metadata });
    },
  );
  const app = await buildApp([]);
  t.after(() => app.close());
  const identity = () =>
    app.inject({
      url: "/v1/profile-identity?id=" + owner,
      headers: { authorization: "Bearer fixture" },
    });
  assert.equal((await identity()).statusCode, 404);
  assert.equal(identityReads, 0);
  profileVisible = true;
  const visible = await identity();
  assert.equal(visible.statusCode, 200);
  assert.deepEqual(visible.json(), {
    avatar: "curie",
    orcid: "0000-0002-1825-0097",
  });
  assert.equal(identityReads, 1);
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
