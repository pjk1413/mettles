import { now } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { userById } from "./repo";
import { exportAccountTables } from "./repo-export";

export function exportWorkspaceAccount(workspaceId: string, userId: string) {
  return inWorkspaceTransaction(workspaceId, async workspace => {
    if (workspace.ownerId !== userId) return null;
    const user = await userById(userId);
    if (!user) return null;
    return { exportedAt: now(), tables: await exportAccountTables(workspaceId, userId, user.authId) };
  });
}
