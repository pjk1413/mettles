import { db } from "../providers";
import { launchList } from "./schema";
import type { JoinInput } from "./types";

export async function add(input: JoinInput, joinedAt: Date): Promise<void> {
  await db().insert(launchList).values({ email: input.email, sites: input.sites ?? null, joinedAt }).onConflictDoNothing();
}

export async function count(): Promise<number> {
  return db().select().from(launchList).then((rows) => rows.length);
}
