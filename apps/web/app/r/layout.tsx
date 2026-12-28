import type { ReactNode } from "react";
import "./[key]/result.css";

export const metadata = { robots: { index: false, follow: false } };
export default function ResultLayout({ children }: { children: ReactNode }) {
  return children;
}
