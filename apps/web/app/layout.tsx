import "@mettles/ui/styles.css";
import { env } from "@mettles/core/providers";
import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";

const schibsted = localFont({
  src: [
    { path: "../../../design/fonts/schibsted-grotesk-latin-400-normal.woff2", weight: "400" },
    { path: "../../../design/fonts/schibsted-grotesk-latin-500-normal.woff2", weight: "500" },
    { path: "../../../design/fonts/schibsted-grotesk-latin-700-normal.woff2", weight: "700" },
    { path: "../../../design/fonts/schibsted-grotesk-latin-800-normal.woff2", weight: "800" },
  ],
  variable: "--schibsted",
  display: "swap",
  adjustFontFallback: "Arial",
});

export function generateMetadata(): Metadata {
  return {
    title: "Mettles",
    description: "Little tools. Less trouble.",
    metadataBase: new URL("/", env().WEB_URL),
  };
}
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={schibsted.variable}>
      <body>{children}</body>
    </html>
  );
}
