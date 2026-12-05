import type { MetadataRoute } from "next";
import { publicPaths, siteOrigin } from "./seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return publicPaths.map(path => ({ url: siteOrigin + path }));
}
