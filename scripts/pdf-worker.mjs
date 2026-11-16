import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const directory = fileURLToPath(
  new URL("../apps/research/public/vendor/", import.meta.url),
);
await mkdir(directory, { recursive: true });
await copyFile(
  require.resolve("pdfjs-dist/build/pdf.worker.min.mjs"),
  directory + "pdf.worker.min.mjs",
);
