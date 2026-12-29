import { plans, workspacePlan, workspaceUsage } from "@mettles/core/billing";
import type { ReactNode } from "react";
import { WorkspaceFrame } from "../../workspace-frame";
import "../sites/sites.css";
import "./jobs.css";

export async function JobFrame({ workspaceId, children }: { workspaceId: string; children: ReactNode }) {
  const [plan, usage] = await Promise.all([workspacePlan(workspaceId), workspaceUsage(workspaceId)]);
  return <div className="sites-frame job-frame"><WorkspaceFrame active="Jobs" used={usage.sites} limit={plans[plan].limits.sites}>{children}</WorkspaceFrame></div>;
}
