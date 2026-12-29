import { eq } from "drizzle-orm";
import { subscriptions } from "../billing/schema";
import { db } from "../providers";

export async function accountSubscription(workspaceId: string) {
  const [row] = await db().select({ id: subscriptions.providerId }).from(subscriptions).where(eq(subscriptions.workspaceId, workspaceId));
  return row?.id ?? null;
}
