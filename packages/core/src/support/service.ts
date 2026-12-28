import { now } from "../providers";
import { store } from "./repo";
import type { SupportInput } from "./types";

export async function sendSupportMessage(input: SupportInput): Promise<void> {
  await store(input, now());
}
