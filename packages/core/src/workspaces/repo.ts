import { eq } from "drizzle-orm";
import { db } from "../providers";
import { workspaces } from "./schema";

export async function byOwner(ownerId: string) {
  const [row] = await db().select().from(workspaces).where(eq(workspaces.ownerId, ownerId));
  return row;
}

export async function insertWorkspace(ownerId: string): Promise<void> {
  await db().insert(workspaces).values({ ownerId }).onConflictDoNothing({ target: workspaces.ownerId });
}

export async function lockWorkspace(id: string) {
  const [row] = await db().select().from(workspaces).where(eq(workspaces.id, id)).for("update");
  return row;
}

export async function updateWorkspaceName(id: string, name: string) {
  await db().update(workspaces).set({ name }).where(eq(workspaces.id, id));
}
