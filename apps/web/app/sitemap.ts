import { env } from "@mettles/core/providers";
import type { MetadataRoute } from "next";
import { publicPaths } from "./public-pages";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  return publicPaths.map(path => ({ url: new URL(path, env().WEB_URL).href }));
}
