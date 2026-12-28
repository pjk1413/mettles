import "@mettles/ui/styles.css";
import type { ReactNode } from "react";

export const metadata = { title: "Mettles", description: "Little tools. Less trouble." };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
