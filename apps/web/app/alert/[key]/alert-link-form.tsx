"use client";

import { Button } from "@mettles/ui";
import { useActionState } from "react";

export function AlertLinkForm({ action, button }: { action: () => Promise<string>; button: string }) {
  const [status, submit, pending] = useActionState(action, "");
  return status ? <p role="status">{status}</p> : <form action={submit}>
    <Button variant="dark" type="submit" disabled={pending}>{pending ? "Confirming…" : button}</Button>
  </form>;
}
