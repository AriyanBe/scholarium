import "dotenv/config";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { OpenAlex } from "../../../packages/source-adapters/src/index.js";
import {
  supabasePublicConfig,
  supabaseSecretKey,
} from "../../api/src/config.js";
import { generateNotifications } from "./notifications.js";
import { scanPublicationAlerts } from "./publication-alerts.js";

const watch = process.argv.includes("--watch");
const interval = Number(process.env.NOTIFICATION_SCAN_MINUTES ?? "60");
try {
  if (
    watch &&
    (!Number.isInteger(interval) || interval < 15 || interval > 1440)
  )
    throw Error("Invalid scan interval");
  const db = createClient(supabasePublicConfig().url, supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const source = new OpenAlex();
  do {
    try {
      const result = await generateNotifications(db, source);
      const publication = await scanPublicationAlerts(db);
      console.log(JSON.stringify({ ...result, publication }));
      process.exitCode = result.failures || publication.failures ? 1 : 0;
    } catch {
      console.error(
        "Notification scan failed. Check database access and provider configuration.",
      );
      process.exitCode = 1;
    }
    if (watch) await delay(interval * 60_000);
  } while (watch);
} catch {
  console.error("Invalid notification worker configuration.");
  process.exitCode = 1;
}
