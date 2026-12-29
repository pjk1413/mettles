import { formDetail } from "@mettles/core/forms";

export async function proofFormPath(workspaceId: string, domain: string, id: string | undefined) {
  return typeof id === "string" && await formDetail(workspaceId, domain, id)
    ? `/app/sites/${encodeURIComponent(domain)}/forms/${encodeURIComponent(id)}` : null;
}
