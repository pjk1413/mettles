import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { viewer } from "../auth-session";

export const metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!await viewer()) redirect("/signin?next=%2Fapp");
  return <main>{children}</main>;
}
