"use client";

import { Button, ButtonLink } from "@mettles/ui";
import { useRef } from "react";
import { CopyText } from "../../r/[key]/result-actions";
import { WatchButton } from "../sites/[domain]/watch-button";

export function ReportActions({ href, domain, turnOff }: {
  href: string; domain: string; turnOff: () => Promise<void>;
}) {
  const confirmation = useRef<HTMLDetailsElement>(null);
  const toggle = useRef<HTMLElement>(null);
  return <div className="report-row-actions">
    <ButtonLink aria-label={`View report for ${domain}`} href={href} rel="noreferrer" variant="outline">View</ButtonLink>
    <CopyText text={href} label="Copy link" fullLink variant="outline" />
    <details ref={confirmation} className="report-turn-off">
      <summary ref={toggle} className="button button-outline" aria-label={`Turn off report for ${domain}`}>Turn off</summary>
      <div className="report-confirm">
        <h3>Turn off this report?</h3>
        <p>The link for {domain} stops working right away. You can create a new one later.</p>
        <form action={turnOff}>
          <WatchButton variant="dark">Turn off this report</WatchButton>
          <Button type="button" variant="outline" onClick={() => {
            if (confirmation.current) confirmation.current.open = false;
            toggle.current?.focus();
          }}>Keep it on</Button>
        </form>
      </div>
    </details>
  </div>;
}
