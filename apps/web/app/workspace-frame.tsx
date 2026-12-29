import type { ReactNode } from "react";
import "./billing.css";

const destinations = [
  ["/app", "To fix"],
  ["/app/sites", "Sites"],
  ["/app/jobs", "Jobs"],
  ["/app/reports", "Reports"],
  ["/app/settings/billing", "Settings"],
] as const;

type Section = (typeof destinations)[number][1];

function Navigation({ label, active }: { label: string; active: Section }) {
  return (
    <nav aria-label={label}>
      {destinations.map(([href, title]) => <a key={href} href={href} aria-current={title === active ? "page" : undefined}>{title}</a>)}
    </nav>
  );
}

export function WorkspaceFrame({ children, used, limit, active }: {
  children: ReactNode; used: number; limit: number; active: Section;
}) {
  return (
    <div className="billing-frame">
      <aside className="billing-side">
        <a className="billing-logo" href="/app">mettles</a>
        <div className="billing-desktop-menu"><Navigation label="Main" active={active} /></div>
        <details className="billing-phone-menu"><summary>Menu</summary><Navigation label="Phone menu" active={active} /></details>
        {limit > 0 && <div className="billing-meter">
          <p>{used} of {limit} sites used</p>
          <progress max={limit} value={used} aria-label="Sites used" />
        </div>}
      </aside>
      <div className="billing-content">{children}</div>
    </div>
  );
}
