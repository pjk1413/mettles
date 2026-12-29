import type { NextConfig } from "next";
import { resolve } from "node:path";
import { loadEnv } from "../../tools/env.mjs";

const root = resolve(import.meta.dirname, "../..");
loadEnv(resolve(root, ".env.local"));

const dev = process.env.NODE_ENV === "development";
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` },
];

const config: NextConfig = {
  // The repo has one agent guide, AGENTS.md at the root. Next must not add its own.
  agentRules: false,
  experimental: { agentUpgrade: false },
  output: "standalone",
  outputFileTracingRoot: root,
  poweredByHeader: false,
  transpilePackages: ["@mettles/base", "@mettles/checks", "@mettles/core", "@mettles/ui"],
  headers: async () => [
    { source: "/:path*", headers: securityHeaders },
    { source: "/:link(verify|reset|confirm-email)", headers: [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ] },
    { source: "/alert/:path*", headers: [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ] },
    { source: "/r/:path*", headers: [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ] },
    { source: "/report/:path*", headers: [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ] },
  ],
};

export default config;
