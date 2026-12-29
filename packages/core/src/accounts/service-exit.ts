import { fakePaymentProvider, now, paymentProvider, transaction } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { lockAccount, removeAccount, userById } from "./repo";
import { accountSubscription } from "./repo-exit";
import { attemptAuthDeletion, queueAuthDeletion } from "./service-deletion";
import { emailAddress } from "./types";

export async function deleteWorkspaceAccount(workspaceId: string, userId: string, typed: unknown) {
  const email = emailAddress.safeParse(typed);
  if (!email.success || email.data !== (await userById(userId))?.email) return "email";
  const result = await transaction(async () => {
    await lockAccount(email.data);
    const user = await userById(userId);
    if (!user || user.email !== email.data) return { state: "email" as const };
    return inWorkspaceTransaction(workspaceId, async workspace => {
      if (workspace.ownerId !== user.id) return { state: "missing" as const };
      const subscriptionId = await accountSubscription(workspace.id);
      if (subscriptionId || workspace.checkoutId) {
        try {
          await paymentProvider().stopForDeletion(subscriptionId, workspace.checkoutId);
        } catch {
          return { state: "payment" as const };
        }
      }
      await fakePaymentProvider()?.deleteWorkspace(workspace.id);
      await queueAuthDeletion(user.authId, now());
      await removeAccount(user.id);
      return { state: "deleted" as const, authId: user.authId };
    });
  });
  if (result.state === "deleted") await attemptAuthDeletion(result.authId);
  return result.state;
}
