import { isPublishableKey } from "../../../packages/shared-types/src/api-keys.js";
export function supabasePublicConfig() {
  const url = process.env.SUPABASE_URL;
  const key =
    process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!url || !key || !isPublishableKey(key))
    throw Error(
      "Configure a Supabase URL and publishable key. Privileged keys cannot be used as public keys.",
    );
  const parsed = new URL(url);
  if (
    parsed.username ||
    parsed.password ||
    !(
      parsed.protocol === "https:" ||
      (parsed.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(parsed.hostname))
    )
  )
    throw Error("Supabase URL must use HTTPS or local development loopback.");
  return { url, key };
}
export function supabaseSecretKey() {
  const key =
    process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (key?.startsWith("sb_secret_") && key.length > 20) return key;
  try {
    if (
      key &&
      JSON.parse(Buffer.from(key.split(".")[1] ?? "", "base64url").toString())
        .role === "service_role"
    )
      return key;
  } catch {}
  throw Error("Configure a server-only Supabase secret key.");
}
