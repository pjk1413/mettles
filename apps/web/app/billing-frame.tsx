import type { ReactNode } from "react";

const destinations = [
  ["/app", "To fix"],
  ["/app/sites", "Sites"],
  ["/app/jobs", "Jobs"],
  ["/app/reports", "Reports"],
  ["/app/settings/billing", "Settings"],
] as const;

function Navigation({ label, settings }: { label: string; settings: boolean }) {
  return (
    <nav aria-label={label}>
      {destinations.map(([href, title]) => <a key={href} href={href} aria-current={settings && title === "Settings" ? "page" : undefined}>{title}</a>)}
    </nav>
  );
}

export function BillingFrame({ children, used, limit, settings = false }: {
  children: ReactNode; used: number; limit: number; settings?: boolean;
}) {
  return (
    <div className="billing-frame">
      <aside className="billing-side">
        <a className="billing-logo" href="/app">mettles</a>
        <div className="billing-desktop-menu"><Navigation label="Main" settings={settings} /></div>
        <details className="billing-phone-menu"><summary>Menu</summary><Navigation label="Phone menu" settings={settings} /></details>
        {limit > 0 && <div className="billing-meter">
          <p>{used} of {limit} sites used</p>
          <progress max={limit} value={used} aria-label="Sites used" />
        </div>}
      </aside>
      <div className="billing-content">{children}</div>
    </div>
  );
}
