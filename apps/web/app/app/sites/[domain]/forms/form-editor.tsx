"use client";

import { Button, PlainTable } from "@mettles/ui";
import { useActionState, useState } from "react";
import { type FormActionState } from "./actions";
import { formFieldRows } from "./form-copy";

export function AddFormEditor({ action, hint }: {
  action: (state: FormActionState, form: FormData) => Promise<FormActionState>; hint: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [choiceIndex, setChoice] = useState("");
  const supported = state.forms?.filter(choice => choice.fingerprint) ?? [];
  const selected = supported.find(choice => String(choice.index) === choiceIndex) ?? supported[0];
  return <form action={submit} className="form-editor">
    <h2>Where is the form?</h2>
    <label htmlFor="form-url">Page address</label>
    <input id="form-url" name="url" type="url" defaultValue={state.url} placeholder={hint} required maxLength={2048} />
    <Button type="submit" name="intent" value="read" variant="outline" disabled={pending}>{pending ? "Working…" : "Read page"}</Button>
    {state.error && <p role="alert" className="form-error">{state.error}</p>}
    {state.forms && <>
      <p className="form-notice" role="status">{state.forms.length === 1 ? "Found one form." : `Found ${state.forms.length} forms.`}</p>
      {state.forms.filter(choice => choice.reason).map(choice => <p key={choice.index}><strong>{choice.label}</strong> {choice.reason}</p>)}
      {selected && <>
        <label htmlFor="form-choice">Choose a form</label>
        <select id="form-choice" name="index" value={selected.index} onChange={event => setChoice(event.target.value)}>
          {supported.map(choice => <option key={choice.index} value={choice.index}>{choice.label}</option>)}
        </select>
        <h2>What we’ll type</h2>
        <PlainTable label="Test answers" columns={["Field", "Test answer"]} rows={formFieldRows(selected)} />
        <Button type="submit" name="intent" value="save" disabled={pending}>Save this form</Button>
      </>}
    </>}
  </form>;
}

export function EditFormEditor({ action, defaults, testMessage }: {
  action: (state: FormActionState, form: FormData) => Promise<FormActionState>;
  defaults: { url: string; name: string; schedule: string; index: number }; testMessage: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return <form action={submit} className="form-editor">
    <input type="hidden" name="index" value={defaults.index} />
    <label htmlFor="form-url">Page address</label>
    <input id="form-url" name="url" type="url" defaultValue={defaults.url} maxLength={2048} required />
    <label htmlFor="form-name">Name</label>
    <input id="form-name" name="name" defaultValue={defaults.name} maxLength={100} required />
    <label htmlFor="form-time">Time each day</label>
    <input id="form-time" name="time" type="time" defaultValue={defaults.schedule} required />
    <p><strong>Test message</strong><br />{testMessage}</p>
    {state.error && <p role="alert" className="form-error">{state.error}</p>}
    <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save form"}</Button>
  </form>;
}
