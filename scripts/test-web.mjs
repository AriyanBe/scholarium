import { spawn } from "node:child_process";
const runner = spawn(
  process.execPath,
  ["--import", "tsx", "--test", "tests/*.test.ts"],
  { stdio: "inherit", env: { ...process.env, TEST_API_TRANSPORT: "web" } },
);
runner.on("exit", (code) => process.exit(code ?? 1));
