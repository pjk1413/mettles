import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { users } from "../../packages/core/src/accounts/schema";
import { subscriptions } from "../../packages/core/src/billing/schema";
import { db, now } from "../../packages/core/src/providers";
import { ensureWorkspace } from "../../packages/core/src/workspaces";

export async function watchWorkspace(plan: "solo" | "agency" | "none" = "solo") {
  const [account] = await db().insert(users).values({ email: `${randomUUID()}@example.test`, authId: randomUUID() }).returning();
  const workspace = await ensureWorkspace(account!.id);
  if (plan !== "none") {
    const period = new Date(now().getTime() + 400 * 86_400_000);
    await db().insert(subscriptions).values({
      workspaceId: workspace.id, providerId: randomUUID(), providerCreatedAt: now(), plan, status: "active", paidThrough: period, periodEnd: period,
    });
  }
  return { id: workspace.id, async remove() { await db().delete(users).where(eq(users.id, account!.id)); } };
}
