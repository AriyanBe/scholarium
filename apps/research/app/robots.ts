import type { MetadataRoute } from "next";
import { publicPages } from "../../../packages/design/information";

export default function robots(): MetadataRoute.Robots {
  const production = process.env.VERCEL_ENV === "production";
  return {
    rules: {
      userAgent: "*",
      disallow: "/",
      ...(production && {
        allow: ["/$", ...publicPages.map((page) => `/${page}$`)],
      }),
    },
    ...(production && { sitemap: "https://scholarium.app/sitemap.xml" }),
  };
}
