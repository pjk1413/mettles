import { db } from "../providers";
import { supportMessages } from "./schema";
import type { SupportInput } from "./types";

export async function store(input: SupportInput, sentAt: Date): Promise<number> {
  const [row] = await db().insert(supportMessages).values({ ...input, sentAt }).returning({ id: supportMessages.id });
  return row!.id;
}
