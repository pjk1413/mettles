import { workspaceForms } from "@mettles/core/forms";
import { jobSummaries } from "@mettles/core/jobs";
import { env } from "@mettles/core/providers";
import { watchOverview } from "@mettles/core/watching";
import { Button, ButtonLink, ToolDrawing } from "@mettles/ui";
import { billingViewer } from "../billing-viewer";
import { signOut } from "./actions";
import { WatchOverview } from "./watch-overview";
import { SiteFrame } from "./sites/site-frame";

const tools = [
  { tool: "domain", name: "Sites", description: "Add your first sites", href: "/app/sites/add" },
  { tool: "links", name: "Links", description: "Choose a page to check" },
  { tool: "security", name: "Security", description: "Starts when you add a site" },
  { tool: "forms", name: "Forms", description: "Test a contact form" },
  { tool: "jobs", name: "Jobs", description: "Connect a backup or script", href: "/app/jobs/add" },
] as const;

export default async function App() {
  const { workspaceId, workspace } = await billingViewer("/app");
  const [overview, jobs, forms] = await Promise.all([watchOverview(workspaceId), jobSummaries(workspaceId), workspaceForms(workspaceId)]);
  if (overview.sites.length || jobs.length) return <WatchOverview workspaceId={workspaceId} overview={overview} jobs={jobs} forms={forms} timeZone={workspace.timeZone} />;
  const paid = env().PAID_SIGNUP === "1";
  return (
    <SiteFrame workspaceId={workspaceId} used={0} active="To fix">
      <h1>Welcome. Let&apos;s fill the board.</h1>
      <p className="site-intro">Start with your sites. Mail, DNS, certificates and security are checked as soon as you add them.</p>
      <div className="site-board">
        {tools.map(item => {
          const content = <><ToolDrawing tool={item.tool} /><span><strong>{item.name}</strong>{item.description}</span></>;
          return "href" in item ? <a key={item.tool} href={item.href}>{content}</a> : <div key={item.tool}>{content}</div>;
        })}
      </div>
      <div className="site-actions">
        {!workspace.paymentCustomerId && <ButtonLink href={paid ? "/plan" : "/notify"} variant="outline">{paid ? "Choose a plan" : "Tell me when it opens"}</ButtonLink>}
        <form action={signOut}><Button variant="outline" type="submit">Sign out</Button></form>
      </div>
    </SiteFrame>
  );
}
