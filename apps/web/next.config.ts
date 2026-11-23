import type { NextConfig } from "next";
import { assertPublicEnvironment } from "../../packages/shared-types/src/public-env";

assertPublicEnvironment(process.env);

const config: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: "export",
  trailingSlash: true,
  poweredByHeader: false,
};
export default config;
