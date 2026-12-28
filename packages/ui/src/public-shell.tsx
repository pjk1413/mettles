import type { ComponentPropsWithoutRef, ReactNode } from "react";

type ButtonProps = ComponentPropsWithoutRef<"button"> & { variant?: "primary" | "outline" | "dark" };

export function Button({ variant = "primary", className = "", ...props }: ButtonProps) {
  return <button className={`button button-${variant} ${className}`} {...props} />;
}

type ButtonLinkProps = ComponentPropsWithoutRef<"a"> & { variant?: ButtonProps["variant"] };

export function ButtonLink({ variant = "primary", className = "", ...props }: ButtonLinkProps) {
  return <a className={`button button-${variant} ${className}`} {...props} />;
}

export function PublicHeader() {
  return (
    <header className="public-header">
      <div className="public-width public-nav">
        <a className="wordmark" href="/">mettles</a>
        <nav aria-label="Main">
          <a href="/#check">Free checks</a>
          <a href="/watch">Watch</a>
          <a href="/pricing">Pricing</a>
          <a href="/signin">Sign in</a>
        </nav>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="public-footer">
      <div className="public-width public-nav">
        <span><strong>mettles</strong>&nbsp; Little tools. Less trouble.</span>
        <nav aria-label="Footer">
          <a href="/guides/spf">Mail guides</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/support">Support</a>
        </nav>
      </div>
    </footer>
  );
}

export function PublicHero({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="public-hero">
      <div className="public-width hero-content">
        <h1>{title}</h1>
        {children && <p>{children}</p>}
        {action && <div className="hero-action">{action}</div>}
      </div>
    </div>
  );
}

export function PublicSection({ children, tone = "plain", className = "" }: { children: ReactNode; tone?: "plain" | "tint"; className?: string }) {
  return <section className={`public-section ${tone === "tint" ? "section-tint" : ""} ${className}`}><div className="public-width">{children}</div></section>;
}

export function Panel({ children, tone = "panel", className = "" }: {
  children: ReactNode;
  tone?: "plain" | "panel" | "blue" | "tint" | "alert";
  className?: string;
}) {
  return <div className={`panel panel-${tone} ${className}`}>{children}</div>;
}

export function Questions({ entries }: { entries: ReadonlyArray<readonly [string, string]> }) {
  return (
    <div className="questions">
      {entries.map(([question, answer], index) => (
        <details key={question} open={index === 0}>
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>
      ))}
    </div>
  );
}
