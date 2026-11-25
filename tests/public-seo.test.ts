import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { default: robots } = require("../apps/research/app/robots.ts");
const { default: sitemap } = require("../apps/research/app/sitemap.ts");
import { publicMetadata } from "../packages/design/public-seo.js";

test("production allows the canonical sitemap and its nine public pages only alongside static assets", () => {
  const original = process.env.VERCEL_ENV;
  try {
    process.env.VERCEL_ENV = "production";
    const policy = robots();
    const urls: string[] = sitemap().map((entry: {url: string}) => entry.url);
    assert.equal(new Set(urls).size, 9);
    assert.equal(policy.sitemap, "https://www.scholarium.app/sitemap.xml");
    assert.deepEqual(policy.rules, {
      userAgent: "*", disallow: "/",
      allow: ["/$", "/sitemap.xml$", "/_next/static/", "/brand/", ...urls.slice(1).map(url => new URL(url).pathname + "$")],
    });
    for (const url of urls) {
      assert.equal(new URL(url).origin, "https://www.scholarium.app");
      const meta = publicMetadata(new URL(url).pathname.slice(1), "Title", "Description");
      assert.equal(meta.alternates.canonical, url);
      assert.equal(meta.openGraph.url, url);
    }
    process.env.VERCEL_ENV = "preview";
    assert.deepEqual(robots(), { rules: { userAgent: "*", disallow: "/" } });
  } finally {
    if (original === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = original;
  }
});
