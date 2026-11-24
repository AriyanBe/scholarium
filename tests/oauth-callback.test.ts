import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { oauthCallbackURL } from "../apps/research/lib/auth-methods.js";

// Exercise the installed SDK across three document lifetimes. Only the
// identity provider and token response are fixtures.
test("Google PKCE verifier survives callback navigation and the session survives refresh", async () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
  let challenge = "";
  let exchanges = 0;
  const user = {
    id: "fixture-user",
    aud: "authenticated",
    app_metadata: { provider: "google" },
    user_metadata: {},
  };
  function client() {
    return createClient("https://auth.example", "fixture-public", {
      auth: {
        flowType: "pkce",
        storage,
        autoRefreshToken: false,
        persistSession: true,
        detectSessionInUrl: false,
      },
      global: {
        fetch: async (input, init) => {
          assert.equal(
            String(input),
            "https://auth.example/auth/v1/token?grant_type=pkce",
          );
          const body = JSON.parse(String(init?.body));
          assert.equal(body.auth_code, "fixture-code");
          assert.equal(
            createHash("sha256").update(body.code_verifier).digest("base64url"),
            challenge,
          );
          exchanges++;
          return Response.json({
            user,
            access_token: "fixture.access.token",
            token_type: "bearer",
            refresh_token: "fixture-refresh",
            expires_in: 3600,
          });
        },
      },
    });
  }
  const redirectTo = oauthCallbackURL(
    "https://www.scholarium.app",
    "https://scholarium.app",
  );
  const result = await client().auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true },
  });
  assert.ifError(result.error);
  const authorize = new URL(result.data.url!);
  assert.equal(authorize.searchParams.get("redirect_to"), redirectTo);
  assert.equal(
    authorize.searchParams.get("code_challenge_method")?.toLowerCase(),
    "s256",
  );
  challenge = authorize.searchParams.get("code_challenge")!;
  const callback = await client().auth.exchangeCodeForSession("fixture-code");
  assert.ifError(callback.error);
  assert.equal(callback.data.user?.id, user.id);
  assert.equal(
    (await client().auth.getSession()).data.session?.user.id,
    user.id,
  );
  assert.equal(exchanges, 1);
});
