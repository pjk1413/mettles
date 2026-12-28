import { db } from "../providers";
import { supportMessages } from "./schema";
import type { SupportInput } from "./types";

export async function store(input: SupportInput, sentAt: Date): Promise<void> {
  await db().insert(supportMessages).values({ ...input, sentAt });
}
