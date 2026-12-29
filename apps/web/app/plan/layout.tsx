import type { ReactNode } from "react";
import "../billing.css";

export const metadata = { robots: { index: false, follow: false } };

export default function PlanLayout({ children }: { children: ReactNode }) {
  return <main>{children}</main>;
}
