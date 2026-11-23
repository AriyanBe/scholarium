// Uses only the existing local Docker container. Never reads hosted credentials.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
const container = "supabase_db_researcher";
const database = `researcher_audit_${Date.now()}`;
const docker = (args, input) =>
  execFileSync("docker", args, {
    input,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
const sql = (input) =>
  docker(
    [
      "exec",
      "-i",
      container,
      "psql",
      "-X",
      "-q",
      "-U",
      "postgres",
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "--single-transaction",
    ],
    input,
  );
const schema = docker([
  "exec",
  container,
  "pg_dump",
  "-U",
  "postgres",
  "-d",
  "postgres",
  "--schema-only",
  "--schema=auth",
  "--no-owner",
  "--no-privileges",
]).replace(/^CREATE TRIGGER bootstrap_user .*;\r?\n/gm, "");
docker(["exec", container, "createdb", "-U", "postgres", database]);
try {
  console.log(sql("SELECT version();"));
  sql(
    schema +
      `
 CREATE SCHEMA extensions;
 GRANT USAGE ON SCHEMA public,auth,extensions TO anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
 -- Reproduce the permissive legacy hosted Supabase defaults deliberately.
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon,authenticated,service_role;
 `,
  );
  for (const file of readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    sql(readFileSync(`supabase/migrations/${file}`, "utf8"));
    console.log(
      `PASS migration: ${file} SHA256=${createHash("sha256")
        .update(readFileSync(`supabase/migrations/${file}`))
        .digest("hex")}`,
    );
  }
  for (const file of readdirSync("supabase/tests")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    const result = sql(readFileSync(`supabase/tests/${file}`, "utf8"));
    console.log(result);
    if (/not ok|Looks like you failed|Bad plan/.test(result))
      throw Error(`Failed pgTAP: ${file}`);
  }
  const lint =
    sql(`CREATE EXTENSION IF NOT EXISTS plpgsql_check WITH SCHEMA extensions;
 SELECT p.oid::regprocedure, c.level, c.message
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
 CROSS JOIN LATERAL extensions.plpgsql_check_function_tb(p.oid,CASE WHEN p.prorettype='trigger'::regtype THEN
 (SELECT tgrelid FROM pg_trigger WHERE tgfoid=p.oid AND NOT tgisinternal LIMIT 1) ELSE 0::oid END) c
 WHERE n.nspname='public' AND l.lanname='plpgsql';`);
  console.log("PL/pgSQL lint:", lint);
  if (/\|\s*error\s*\|/.test(lint)) throw Error("PL/pgSQL lint errors");
  console.log(
    "PASS isolated fresh PostgreSQL migration audit. Hosted project untouched.",
  );
} finally {
  // This name is generated above, never supplied by user or environment.
  if (!/^researcher_audit_\d+$/.test(database))
    throw Error("Unsafe cleanup target");
  docker(["exec", container, "dropdb", "-U", "postgres", "--force", database]);
}
