import { deliverEmail, queueEmail, supportEmail } from "../outbox";
import { env, now, transaction } from "../providers";
import { store } from "./repo";
import type { SupportInput } from "./types";

export async function sendSupportMessage(input: SupportInput): Promise<void> {
  const destination = env().SUPPORT_EMAIL;
  const key = await transaction(async () => {
    const id = await store(input, now());
    if (!destination) return undefined;
    const key = `support/${id}`;
    await queueEmail(key, "support", supportEmail(destination, input.email, input.message));
    return key;
  });
  if (key) await deliverEmail(key);
}
