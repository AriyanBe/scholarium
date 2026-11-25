import {authFlow, oauthCallbackURL} from "../apps/research/lib/auth-methods.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPublishableKey } from "../packages/shared-types/src/api-keys.js";
import { assertPublicEnvironment } from "../packages/shared-types/src/public-env.js";
import { validEncryptionKey } from "../services/api/src/security.js";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
test("modern public keys accepted and privileged keys rejected before client bundling", () => {
  const pub = "sb_publishable_" + "x".repeat(32),
    secret = "sb_secret_" + "x".repeat(32);
  assert.ok(isPublishableKey(pub));
  assert.equal(isPublishableKey(secret), false);
  assert.doesNotThrow(() =>
    assertPublicEnvironment({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: pub }),
  );
  assert.throws(
    () =>
      assertPublicEnvironment({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: secret }),
    /privileged/,
  );
  assert.throws(
    () => assertPublicEnvironment({ NEXT_PUBLIC_ENCRYPTION_KEY: "private" }),
    /privileged/,
  );
  const legacy =
    "eyJ0eXAiOiJKV1QifQ." +
    Buffer.from(JSON.stringify({ role: "service_role" })).toString(
      "base64url",
    ) +
    ".signature";
  assert.equal(isPublishableKey(legacy), false);
  assert.throws(
    () => assertPublicEnvironment({ NEXT_PUBLIC_SUPABASE_ANON_KEY: legacy }),
    /privileged/,
  );
});
test("Zotero encryption requires exactly 32 bytes in canonical base64", () => {
  assert.ok(validEncryptionKey(randomBytes(32).toString("base64")));
  assert.equal(validEncryptionKey(randomBytes(31).toString("base64")), false);
  assert.equal(
    validEncryptionKey(randomBytes(32).toString("base64") + "!"),
    false,
  );
  assert.equal(validEncryptionKey("YOUR_BASE64_32_BYTE_KEY"), false);
});

test("client-only recovery links work across browsers and fail closed", () => {
  const client = readFileSync("apps/research/lib/client.ts", "utf8");
  const callback = readFileSync(
    "apps/research/app/(private)/auth/callback/page.tsx",
    "utf8",
  );
  const auth = readFileSync("apps/research/app/(private)/auth/page.tsx", "utf8");
  assert.match(client,/authFlow\(location.pathname,/);
  assert.equal(authFlow("/auth",""),"implicit");
  assert.equal(authFlow("/auth/callback","?recovery=1"),"implicit");
  assert.equal(authFlow("/auth/provider","?provider=google"),"pkce");
  assert.equal(authFlow("/auth/callback","?oauth=1&code=fixture"),"pkce");
  assert.match(callback, /exchangeCodeForSession\(code\)/);
  assert.match(callback, /fragment\.get\("type"\) === "recovery"/);
  assert.match(auth, /mode === "password" && !recoveryReady/);
});

test("account creation and recovery require matching passwords", () => {
  const auth = readFileSync("apps/research/app/(private)/auth/page.tsx", "utf8");
  assert.match(auth, /Retype new password/);
  assert.match(auth, /password !== passwordConfirmation/);
  assert.match(auth, /The passwords do not match\./);
});


test("OAuth callbacks preserve the verifier origin on Preview and use only the configured production alias", () => {
  const www = "https://www.scholarium.app";
  const apex = "https://scholarium.app";
  const path = "/auth/callback?oauth=1";
  assert.equal(oauthCallbackURL(www, apex + "/"), apex + path);
  assert.equal(oauthCallbackURL(www, www), www + path);
  assert.equal(oauthCallbackURL(www, "https://unrelated.example"), www + path);
  const preview = "https://release-staging.example";
  assert.equal(oauthCallbackURL(preview, apex), preview + path);
  assert.equal(authFlow("/auth/callback", "?code=one-time"), "pkce");
  assert.equal(authFlow("/auth/callback", "?recovery=1"), "implicit");
});
test("ORCID verification uses the existing session and finishes before the sign-in exchange", () => {
  const settings = readFileSync("apps/research/components/account-identity.tsx", "utf8");
  const callback = readFileSync("apps/research/app/(private)/auth/callback/page.tsx", "utf8");
  assert.match(settings, /auth\.linkIdentity\(/);
  assert.doesNotMatch(settings, /signInWithOAuth/);
  assert.match(settings, /new URL\("\/auth\/callback\?link=orcid", location.origin\)/);
  assert.equal(authFlow("/auth/callback", "?link=orcid"), "pkce");
  const linkBranch = callback.slice(callback.indexOf("if (linking) {"), callback.indexOf('if (params.get("oauth")'));
  assert.match(linkBranch, /getUser\(\)/);
  assert.match(linkBranch, /data.user\?\.id !== intent.owner/);
  assert.match(linkBranch, /verifiedOrcid\(data.user\)/);
  assert.match(linkBranch, /location.replace\("\/settings#profile"\)/);
  assert.doesNotMatch(linkBranch, /exchangeCodeForSession|\/workspace|\/onboarding/);
});
