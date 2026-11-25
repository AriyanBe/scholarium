import { publicOrigin } from "../../../packages/design/public-seo";
import type { MetadataRoute } from "next";
import { publicPages } from "../../../packages/design/information";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", ...publicPages].map((page) => ({
    url: `${publicOrigin}/${page}`,
  }));
}
