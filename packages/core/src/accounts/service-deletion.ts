import { authProvider, now, transaction } from "../providers";
import { deferAuthDeletion, dueAuthDeletion, finishAuthDeletion } from "./repo-deletion";

export { queueAuthDeletion } from "./repo-deletion";

export function attemptAuthDeletion(authId?: string) {
  return transaction(async () => {
    const work = await dueAuthDeletion(now(), authId);
    if (!work) return false;
    try {
      await authProvider().deleteUser(work.authId);
    } catch {
      const delay = Math.min(3_600_000, 60_000 * 2 ** work.attempts);
      await deferAuthDeletion(work.authId, work.attempts + 1, new Date(now().getTime() + delay));
      return true;
    }
    await finishAuthDeletion(work.authId);
    return true;
  });
}

export async function retryAuthDeletions() {
  let attempts = 0;
  while (attempts < 20 && await attemptAuthDeletion()) attempts++;
  return attempts;
}
