import { ensureWorkspace } from "@mettles/core/workspaces";
import { redirect } from "next/navigation";
import { viewer } from "./auth-session";

export async function billingViewer(path: string) {
  const account = await viewer();
  if (!account) redirect(`/signin?next=${encodeURIComponent(path)}`);
  const workspace = await ensureWorkspace(account.id);
  return { workspaceId: workspace.id, email: account.email, workspace };
}

export function paymentDate(date: Date, timeZone: string, year?: "numeric") {
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year, timeZone }).format(date);
}

export function paymentAmount(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}
