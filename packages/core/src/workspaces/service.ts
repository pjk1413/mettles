import { z } from "zod";
import { transaction } from "../providers";
import { byOwner, insertWorkspace, lockWorkspace, updateWorkspaceProfile } from "./repo";

export type Workspace = NonNullable<Awaited<ReturnType<typeof byOwner>>>;

export async function ensureWorkspace(ownerId: string): Promise<Workspace> {
  await insertWorkspace(ownerId);
  const existing = await byOwner(ownerId);
  if (!existing) throw new Error("The workspace could not be created.");
  return existing;
}

export async function inWorkspaceTransaction<T>(workspaceId: string, work: (workspace: Workspace) => Promise<T>): Promise<T> {
  return transaction(async () => {
    const workspace = await lockWorkspace(workspaceId);
    if (!workspace) throw new Error("The workspace is missing.");
    return work(workspace);
  });
}

export async function changeWorkspaceName(workspaceId: string, input: unknown, zone?: unknown) {
  const name = z.string().trim().min(1).max(100).regex(/^[^@\p{Cc}\p{Zl}\p{Zp}]+$/u).safeParse(input);
  if (!name.success) return false;
  const timeZone = z.string().min(1).max(64).refine(value => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return !/^[+-]/u.test(value);
    } catch {
      return false;
    }
  }).optional().safeParse(zone);
  if (!timeZone.success) return false;
  await inWorkspaceTransaction(workspaceId, () => updateWorkspaceProfile(workspaceId, name.data, timeZone.data));
  return true;
}
