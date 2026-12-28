"use client";

import { Button } from "@mettles/ui";
import { useActionState } from "react";
import { submitNotify, submitSupport } from "./actions";

function ErrorText({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} className="field-error" role="alert">{message}</p> : null;
}

function EmailField({ label, value, error }: { label: string; value?: string; error?: string }) {
  return (
    <div>
      <label htmlFor="public-email">{label}</label>
      <input id="public-email" name="email" type="email" autoComplete="email" required
        maxLength={254} defaultValue={value} aria-invalid={!!error} aria-describedby={error ? "email-error" : undefined} />
      <ErrorText id="email-error" message={error} />
    </div>
  );
}

export function NotifyForm() {
  const [state, action, pending] = useActionState(submitNotify, {}, "/notify");
  return (
    <form className="public-form notify-form" action={action} noValidate>
      <EmailField label="Email" value={state.email} error={state.emailError} />
      <div>
        <label htmlFor="sites">How many sites do you look after? (optional)</label>
        <select id="sites" name="sites" defaultValue={state.sites ?? ""}
          aria-invalid={!!state.sitesError} aria-describedby={state.sitesError ? "sites-error" : undefined}>
          <option value="">Choose one</option>
          <option value="1-5">1 to 5</option>
          <option value="6-50">6 to 50</option>
          <option value="51+">More than 50</option>
        </select>
        <ErrorText id="sites-error" message={state.sitesError} />
      </div>
      <Button disabled={pending}>Put me on the list</Button>
      <p className="section-note">One email, then nothing else. You can keep using the free checks until then.</p>
    </form>
  );
}

export function SupportForm({ sent, maxLength }: { sent: boolean; maxLength: number }) {
  const [state, action, pending] = useActionState(submitSupport, {}, "/support");
  return (
    <form className="public-form" action={action} noValidate>
      {sent && <p role="status">Your message was sent.</p>}
      <EmailField label="Your email" value={state.email} error={state.emailError} />
      <div>
        <label htmlFor="message">What&apos;s happening?</label>
        <textarea id="message" name="message" rows={5} maxLength={maxLength} required
          defaultValue={state.message} aria-invalid={!!state.messageError} aria-describedby={state.messageError ? "message-error" : undefined} />
        <ErrorText id="message-error" message={state.messageError} />
      </div>
      <Button disabled={pending}>Send message</Button>
    </form>
  );
}
