import tseslint from "typescript-eslint";
export default tseslint.config(
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "apps/web/.next/**",
      "apps/web/.next-production/**",
      "apps/web/out/**",
      "apps/web/next-env.d.ts",
      "apps/research/.next/**",
      "apps/research/.next-production/**",
      "apps/research/next-env.d.ts",
      "apps/research/public/vendor/**",
    ],
  },
  ...tseslint.configs.recommended,
  { rules: { "@typescript-eslint/no-explicit-any": "off" } },
);
