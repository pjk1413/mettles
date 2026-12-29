import { plans, workspacePlan } from "@mettles/core/billing";
import type { ReactNode } from "react";
import { WorkspaceFrame } from "../../workspace-frame";
import "./sites.css";

export async function SiteFrame({ children, workspaceId, used, active = "Sites" }: {
  children: ReactNode; workspaceId: string; used: number; active?: "Sites" | "To fix" | "Reports";
}) {
  const plan = await workspacePlan(workspaceId);
  return <div className="sites-frame"><WorkspaceFrame active={active} used={used} limit={plans[plan].limits.sites}>{children}</WorkspaceFrame></div>;
}
