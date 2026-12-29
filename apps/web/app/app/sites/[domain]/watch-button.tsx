"use client";

import { Button } from "@mettles/ui";
import { useFormStatus } from "react-dom";

export function WatchButton({ children, variant = "outline", busy = "Saving…" }: {
  children: string; variant?: "primary" | "dark" | "outline"; busy?: string;
}) {
  const { pending } = useFormStatus();
  return <Button type="submit" variant={variant} disabled={pending}>{pending ? busy : children}</Button>;
}
