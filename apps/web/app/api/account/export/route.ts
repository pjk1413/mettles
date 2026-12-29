import { exportWorkspaceAccount } from "@mettles/core/accounts";
import { errorResponse } from "@mettles/core/http";
import { ensureWorkspace } from "@mettles/core/workspaces";
import { viewer } from "../../../auth-session";

export async function GET() {
  const account = await viewer();
  if (!account) return errorResponse(401, "sign_in", "Sign in to download your data.");
  const workspace = await ensureWorkspace(account.id);
  const exported = await exportWorkspaceAccount(workspace.id, account.id);
  if (!exported) return errorResponse(404, "missing", "This account is unavailable.");
  return new Response(JSON.stringify(exported, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": 'attachment; filename="mettles-data.json"',
      "cache-control": "private, no-store",
    },
  });
}
