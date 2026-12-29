"use client";

import { Button } from "@mettles/ui";
import { useActionState, useRef } from "react";
import { WatchButton } from "../../sites/[domain]/watch-button";
import { deleteAccount, saveAccountPassword } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState(saveAccountPassword, {});
  return <details className="account-disclosure">
    <summary className="button button-outline">Change password</summary>
    <form action={action} className="account-fields">
      <label htmlFor="current-password">Current password</label>
      <input id="current-password" name="current" type="password" autoComplete="current-password" required maxLength={1024} />
      <label htmlFor="new-password">New password</label>
      <input id="new-password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} />
      <label htmlFor="again-password">Repeat new password</label>
      <input id="again-password" name="again" type="password" autoComplete="new-password" required minLength={12} maxLength={72} />
      {state.error && <p role="alert">{state.error}</p>}
      <Button type="submit" variant="outline" disabled={pending}>{pending ? "Saving…" : "Save password"}</Button>
    </form>
  </details>;
}

export function DeleteAccountForm({ open }: { open: boolean }) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const control = useRef<HTMLElement>(null);
  return <details ref={disclosure} open={open || undefined} className="account-disclosure account-delete">
    <summary ref={control} className="button button-outline">Delete account</summary>
    <form action={deleteAccount} className="account-delete-confirm account-fields">
      <h3>Delete your account?</h3>
      <p>This cancels your plan and deletes your account data. Type your email to confirm.</p>
      <label htmlFor="delete-email">Type your email</label>
      <input id="delete-email" name="email" type="email" required maxLength={254} autoComplete="off" />
      <div className="account-form-actions">
        <WatchButton variant="dark" busy="Deleting…">Delete account now</WatchButton>
        <Button type="button" variant="outline" onClick={() => {
          if (disclosure.current) disclosure.current.open = false;
          control.current?.focus();
        }}>Keep my account</Button>
      </div>
    </form>
  </details>;
}
