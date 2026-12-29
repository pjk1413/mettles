import { ButtonLink, Panel } from "@mettles/ui";
import type { ReactNode } from "react";

export function AuthFrame({ headline, intro, foot = "Little tools. Less trouble.", title, children }: {
  headline: string; intro?: string; foot?: string; title: string; children: ReactNode;
}) {
  return (
    <div className="auth-frame">
      <header className="auth-brand">
        <a href="/">mettles</a>
        <div>
          <h1>{headline}</h1>
          {intro && <p>{intro}</p>}
        </div>
        <p>{foot}</p>
      </header>
      <div className="auth-content">
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function ExpiredLink({ reset = false }: { reset?: boolean }) {
  return <div className="auth-problem">
    <Panel className="problem-panel">
      <p className="form-note">Verification link</p>
      <h1><span className="problem-mark" aria-hidden="true" />This link has expired</h1>
      <p>Links work for one hour. We can send you a fresh one.</p>
      <ButtonLink variant="dark" href={reset ? "/forgot" : "/signup/resend"}>Send a new link</ButtonLink>
    </Panel>
  </div>;
}
