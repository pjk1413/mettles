"use client";

import { Button } from "@mettles/ui";
import { useActionState, useEffect, useId, useRef } from "react";
import { waitText } from "./check-copy";
import { submitFreeCheck } from "./free-check-action";

export function CheckForm({ domain = "", button = "Run free checks", id, destination }: {
  domain?: string; button?: string; id?: string; destination?: "mail";
}) {
  const [state, action, pending] = useActionState(submitFreeCheck, {});
  const message = useId();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state.error === "invalid") field.current?.focus();
  }, [state]);
  return (
    <form id={id} className="check-form" action={action} noValidate>
      {destination && <input type="hidden" name="destination" value={destination} />}
      <input ref={field} aria-label="Your domain" name="domain" type="text" placeholder="northpine.example" defaultValue={state.domain ?? domain}
        maxLength={1024} required aria-invalid={state.error === "invalid"} aria-describedby={state.error ? message : undefined} />
      <Button type="submit" disabled={pending}>{button}</Button>
      {state.error && <div role="alert" id={message} className="check-message">
        {state.error === "invalid" && <>
          <strong>{state.domain?.trim() ? `${state.domain.trim()} doesn't look like a domain` : "Enter a domain"}</strong>
          <p>Include the ending, such as northpine.example.</p>
        </>}
        {state.error === "limited" && <>
          <strong>That&apos;s a lot of checks</strong>
          <p>You can run more in {waitText(state.seconds ?? 1)}. Earlier result links still work.</p>
        </>}
        {state.error === "off" && <>
          <strong>Free checks are paused</strong>
          <p>Earlier result links still work.</p>
        </>}
      </div>}
    </form>
  );
}
