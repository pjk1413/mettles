import { transaction } from "../providers";
import { byOwner, insertWorkspace, lockWorkspace } from "./repo";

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
