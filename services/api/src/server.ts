import "dotenv/config";
import { buildApp } from "./app.js";
import { supabasePublicConfig, supabaseSecretKey } from "./config.js";
import { validEncryptionKey } from "./security.js";
if (process.env.SUPABASE_URL) {
  supabasePublicConfig();
  supabaseSecretKey();
}
if (
  process.env.INTEGRATION_ENCRYPTION_KEY &&
  !validEncryptionKey(process.env.INTEGRATION_ENCRYPTION_KEY)
)
  throw Error(
    "INTEGRATION_ENCRYPTION_KEY must be canonical base64 encoding of 32 bytes.",
  );
const app = await buildApp();
await app.listen({
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? "127.0.0.1",
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    void app.close();
  });
