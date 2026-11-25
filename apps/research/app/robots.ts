import { publicOrigin } from "../../../packages/design/public-seo";
import type { MetadataRoute } from "next";
import { publicPages } from "../../../packages/design/information";

export default function robots(): MetadataRoute.Robots {
  const production = process.env.VERCEL_ENV === "production";
  return {
    rules: {
      userAgent: "*",
      disallow: "/",
      ...(production && {
        allow: ["/$", "/sitemap.xml$", "/_next/static/", "/brand/", ...publicPages.map((page) => `/${page}$`)],
      }),
    },
    ...(production && { sitemap: publicOrigin + "/sitemap.xml" }),
  };
}
