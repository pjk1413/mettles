"use client";

import type { ResultTool } from "@mettles/core/results";
import { Button } from "@mettles/ui";
import { useActionState, useId, useState } from "react";
import { recheckAction } from "./recheck-action";

export function CopyText({ text, label, fullLink = false, variant = "dark" }: {
  text: string; label: string; fullLink?: boolean; variant?: "dark" | "outline";
}) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      const value = fullLink ? new URL(text, location.origin).href : text;
      await navigator.clipboard.writeText(value);
      setMessage("Copied");
    } catch {
      setMessage("Couldn't copy automatically.");
    }
  }
  return (
    <span className="copy-control">
      <Button type="button" variant={variant} onClick={copy}>{label}</Button>
      {message && <span role="status">{message}</span>}
    </span>
  );
}

export function Recheck({ keyValue, tool, selector, primary = false }: {
  keyValue: string; tool: ResultTool; selector?: string | null; primary?: boolean;
}) {
  const [state, action, pending] = useActionState(recheckAction.bind(null, keyValue, tool), {});
  const field = useId();
  const selectorMode = selector !== undefined;
  return (
    <form className={selectorMode ? "selector-form" : "recheck-form"} action={action} noValidate>
      {selectorMode && <div>
        <label htmlFor={field}>DKIM selector</label>
        <input id={field} name="selector" defaultValue={state.selector ?? selector ?? ""} maxLength={253} required
          aria-invalid={!!state.error} aria-describedby={state.error ? field + "-error" : undefined} />
      </div>}
      <Button type="submit" variant={selectorMode ? "outline" : primary ? "primary" : "dark"} disabled={pending}>
        {pending ? "Checking again…" : selectorMode ? "Check DKIM" : "I fixed it, check again"}
      </Button>
      {state.error && <p id={field + "-error"} className="recheck-error" role="alert">{state.error}</p>}
    </form>
  );
}
