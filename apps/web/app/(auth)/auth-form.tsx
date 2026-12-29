"use client";

import { Button } from "@mettles/ui";
import { useActionState, useId } from "react";
import { submitForgot, submitResend, submitReset, submitSignIn, submitSignup, submitVerify } from "./auth-actions";

const forms = {
  signup: { action: submitSignup, button: "Create account" },
  signin: { action: submitSignIn, button: "Sign in" },
  forgot: { action: submitForgot, button: "Send reset link" },
  resend: { action: submitResend, button: "Send a new link" },
  sent: { action: submitResend, button: "Send it again" },
  verify: { action: submitVerify, button: "Confirm my email" },
  reset: { action: submitReset, button: "Save and sign in" },
} as const;

function Field({ name, label, type, autocomplete, hint, value, error }: {
  name: string; label: string; type: "email" | "password"; autocomplete: string;
  hint?: string; value?: string; error?: string;
}) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ");
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input id={id} name={name} type={type} autoComplete={autocomplete} defaultValue={value} required
        maxLength={type === "email" ? 254 : 1024} aria-invalid={Boolean(error)} aria-describedby={describedBy || undefined} />
      {hint && <p className="form-note" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="form-note form-error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}

export function AccountForm({ mode, linkKey, next }: { mode: keyof typeof forms; linkKey?: string; next?: string }) {
  const form = forms[mode];
  const [state, action, pending] = useActionState(form.action, {});
  const asksEmail = mode === "signup" || mode === "signin" || mode === "forgot" || mode === "resend";
  const asksPassword = mode === "signup" || mode === "signin" || mode === "reset";
  return (
    <form action={action} className="auth-form" noValidate>
      {linkKey && <input type="hidden" name="key" value={linkKey} />}
      {next && <input type="hidden" name="next" value={next} />}
      {asksEmail && <Field name="email" label={mode === "signup" ? "Work email" : "Email"} type="email"
        autocomplete="email" value={state.email} error={state.emailError} />}
      {asksPassword && <Field name="password" label={mode === "reset" ? "New password" : "Password"} type="password"
        autocomplete={mode === "signin" ? "current-password" : "new-password"} error={state.passwordError}
        hint={mode === "signin" ? undefined : "At least 12 characters"} />}
      {mode === "reset" && <Field name="again" label="Type it again" type="password" autocomplete="new-password" error={state.againError} />}
      {state.message && <p role="alert" className="form-error">{state.message}</p>}
      <Button type="submit" disabled={pending} variant={mode === "sent" ? "outline" : "primary"}>{form.button}</Button>
      {state.sent && <p role="status">Check your inbox for the new link.</p>}
    </form>
  );
}
