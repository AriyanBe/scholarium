import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { parse } from "dotenv";
const git = (args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
const privateValues = [];
for (const file of [
  ".env",
  ".env.example",
  "apps/research/.env.local",
  "apps/web/.env.local",
]) {
  if (!existsSync(file)) continue;
  for (const [name, value] of Object.entries(parse(readFileSync(file))))
    if (
      value.length > 15 &&
      !/^(YOUR_|CHANGE_ME|<)/.test(value) &&
      /SECRET|SERVICE_ROLE|ENCRYPTION|PASSWORD|ZOTERO.*KEY|NCBI_API_KEY|OPENALEX_API_KEY/.test(
        name,
      )
    )
      privateValues.push(value);
}
function findings(content) {
  const types = new Set();
  if (/sb_secret_[A-Za-z0-9_-]{20,}/.test(content))
    types.add("Supabase secret key");
  if (
    /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/.test(content)
  )
    types.add("GitHub token");
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(content))
    types.add("Private key");
  for (const token of content.match(
    /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
  ) ?? []) {
    try {
      const claims = JSON.parse(
        Buffer.from(token.split(".")[1], "base64url").toString(),
      );
      if (claims.role === "service_role" && claims.iss !== "supabase-demo")
        types.add("Service-role JWT");
    } catch {}
  }
  for (const value of privateValues)
    if (content.includes(value)) types.add("Configured private credential");
  return [...types];
}
let count = 0;
function inspect(label, content) {
  const types = findings(content);
  if (types.length) {
    console.log(JSON.stringify({ location: label, types }));
    count++;
  }
}
const paths = git(["ls-files", "-z"]).split("\0").filter(Boolean);
for (const path of paths) {
  if (existsSync(path))
    inspect(`working tree:${path}`, readFileSync(path, "utf8"));
  try {
    inspect(`index:${path}`, git(["show", `:${path}`]));
  } catch {}
}
if (process.argv.includes("--history")) {
  const objects = git(["rev-list", "--objects", "--all", "--reflog"])
    .trim()
    .split("\n")
    .map((line) => {
      const [oid, ...rest] = line.split(" ");
      return { oid, path: rest.join(" ") };
    })
    .filter((o) => o.path);
  const data = execFileSync("git", ["cat-file", "--batch"], {
    input: objects.map((o) => o.oid).join("\n") + "\n",
    maxBuffer: 128 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let offset = 0;
  for (const object of objects) {
    const end = data.indexOf(10, offset);
    const [, type, sizeText] = data.subarray(offset, end).toString().split(" ");
    const size = Number(sizeText);
    offset = end + 1;
    if (type === "blob")
      inspect(
        `history:${object.oid}:${object.path}`,
        data.subarray(offset, offset + size).toString(),
      );
    offset += size + 1;
  }
}
if (process.argv.includes("--artifacts")) {
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const p = dir + "/" + name;
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(?:js|mjs|json|html|map|log|txt)$/.test(name))
        inspect(p, readFileSync(p, "utf8"));
    }
  };
  for (const p of [
    "apps/research/.next",
    "apps/research/.next-production",
    "apps/web/.next",
    "apps/web/.next-production",
    "apps/web/out",
    "dist",
  ])
    walk(p);
  for (const name of readdirSync("."))
    if (name.endsWith(".log")) inspect(name, readFileSync(name, "utf8"));
}
console.log(
  JSON.stringify({
    secretLocations: count,
    historyScanned: process.argv.includes("--history"),
    artifactsScanned: process.argv.includes("--artifacts"),
  }),
);
process.exitCode = count ? 1 : 0;
