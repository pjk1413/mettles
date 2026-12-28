import "@mettles/ui/styles.css";
import { env } from "@mettles/core/providers";
import type { Metadata } from "next";
import type { ReactNode } from "react";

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
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
