"use client";

import type { SiteLine } from "@mettles/core/sites";
import { Button, Panel } from "@mettles/ui";
import { useActionState, useEffect, useRef } from "react";
import { submitSites } from "./actions";

function SitePreviewLine({ line }: { line: SiteLine }) {
  const invalid = line.status === "invalid";
  return (
    <li>
      <span aria-hidden="true" className={invalid ? "site-mark alert" : "site-mark"}>{invalid ? "!" : line.status === "ready" ? "✓" : "–"}</span>
      <div>
        <strong><code>{invalid ? line.value : line.domain}</code></strong>
        <p>{invalid ? line.reason : line.status === "ready" ? "Ready to watch" : line.status === "saved" ? "Already added" : "Already in this list"}
          {invalid && line.suggestion && <> Did you mean <code>{line.suggestion}</code>?</>}
        </p>
      </div>
    </li>
  );
}

export function SiteBatch({ limit }: { limit: number }) {
  const [state, action, pending] = useActionState(submitSites, { raw: "" });
  const form = useRef<HTMLFormElement>(null);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const preview = state.preview;
  useEffect(() => {
    if (preview) reviewTitle.current?.focus();
  }, [preview]);
  const ready = preview?.lines.filter(line => line.status === "ready").length ?? 0;
  const invalid = preview?.lines.filter(line => line.status === "invalid").length ?? 0;
  const existing = (preview?.lines.length ?? 0) - ready - invalid;
  const over = Boolean(preview?.tooMany || preview && ready > preview.room);
  return (
    <form action={action} ref={form}>
      <div className="site-batch">
        <div>
          <label htmlFor="site-domains">Domains</label>
          <textarea id="site-domains" name="domains" rows={9} defaultValue={state.raw}
            onPaste={() => requestAnimationFrame(() => {
              const review = form.current?.querySelector<HTMLButtonElement>('button[value="preview"]');
              if (review && !review.disabled) form.current?.requestSubmit(review);
            })} />
        </div>
        {preview && (
          <section aria-labelledby="site-preview">
            <h2 id="site-preview" ref={reviewTitle} tabIndex={-1}>{ready} ready, {invalid} to correct{existing > 0 && `, ${existing} already listed`}</h2>
            <ul className="site-preview">{preview.lines.map((line, index) => <SitePreviewLine key={index} line={line} />)}</ul>
          </section>
        )}
      </div>
      {state.error && <p role="alert" className="site-error">{state.error}</p>}
      {over && <Panel tone="alert" className="site-limit">
        <p>Add sites</p>
        <h2><span className="site-mark alert" aria-hidden="true">!</span> {limit > 0 && preview?.room === 0 && !preview.tooMany
          ? `You've used all ${limit} sites` : "These sites won't fit yet"}</h2>
        <p role="alert">{preview?.tooMany ? "Paste up to 50 domains at a time." : `Only ${preview?.room} more ${preview?.room === 1 ? "site fits" : "sites fit"} on your plan. Nothing was added.`}</p>
      </Panel>}
      <div className="site-actions">
        {ready > 0 && <Button name="intent" value="add" disabled={pending || over}>Watch {ready} {ready === 1 ? "site" : "sites"}</Button>}
        <Button name="intent" value="preview" variant="outline" disabled={pending}>Review sites</Button>
        <span>Only add sites you&apos;re responsible for.</span>
      </div>
    </form>
  );
}
