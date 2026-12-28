import { env } from "@mettles/core/providers";
import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/app", "/r", "/report", "/api"] },
    sitemap: new URL("/sitemap.xml", env().WEB_URL).href,
  };
}
