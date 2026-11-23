import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const mode = process.argv[2];
if (mode === "dev") await import("./pdf-worker.mjs");
if (!["dev", "start"].includes(mode)) throw Error("Expected dev or start");
const executable = fileURLToPath(
  new URL("../node_modules/next/dist/bin/next", import.meta.url),
);
const child = spawn(
  process.execPath,
  [
    executable,
    mode,
    ...(mode === "dev" ? ["--webpack"] : []),
    "--hostname",
    process.env.HOST || "127.0.0.1",
    "-p",
    (mode === "dev" ? process.env.APP_PORT : process.env.PORT) || "3002",
  ],
  {
    cwd: fileURLToPath(new URL("../apps/research/", import.meta.url)),
    stdio: "inherit",
    env: process.env,
  },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
