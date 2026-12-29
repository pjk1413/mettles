"use client";

import { Button } from "@mettles/ui";
import { useActionState } from "react";
import { CopyText } from "../../../r/[key]/result-actions";
import { saveWebhookAction } from "./actions";

export function WebhookForm({ configured }: { configured: boolean }) {
  const [state, submit, pending] = useActionState(saveWebhookAction, {});
  return <form action={submit} className="connect-form">
    <label htmlFor="webhook-address">Address</label>
    <input id="webhook-address" required name="address" type="url" maxLength={2048} placeholder="https://your-site.example/alerts"
      aria-describedby="webhook-address-help" />
    <p id="webhook-address-help" className="connect-help">Must start with https://</p>
    <div className="connect-secret">
      <strong>Signing secret</strong>
      {state.secret ? <>
        <p role="status">Webhook saved. Copy this secret now.</p>
        <code data-testid="webhook-secret">{state.secret}</code>
        <CopyText text={state.secret} label="Copy secret" variant="outline" />
      </> : <p>{configured ? "Saved. Save a new address to get a new secret." : "Shown once, after you save."}</p>}
      <p>Use it to check that a message really came from us.</p>
    </div>
    {state.error && <p className="connect-error" role="alert">{state.error}</p>}
    <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save webhook"}</Button>
  </form>;
}
