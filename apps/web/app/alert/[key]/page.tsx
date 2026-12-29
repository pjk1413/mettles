import { alertLinkPurpose, followAlertLink } from "@mettles/core/alerts";
import { PublicHeader, PublicSection } from "@mettles/ui";
import { notFound } from "next/navigation";
import { accountRequest } from "../../auth-session";
import { AlertLinkForm } from "./alert-link-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Email alerts | Mettles", robots: { index: false, follow: false } };

const actions = {
  confirm: { title: "Confirm your email alerts", text: "Alert emails will go to the address that received this link.", button: "Confirm alerts" },
  stop: { title: "Stop these email alerts", text: "This address will stop getting alert emails from this workspace.", button: "Stop alerts" },
  expected: { title: "Mark this change as expected", text: "Mettles will use the new value as the starting point for this check.", button: "Mark as expected" },
};
const completed = {
  confirm: "Email alerts confirmed",
  stop: "Email alerts stopped",
  expected: "Change marked as expected",
};

export default async function AlertLinkPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const purpose = await alertLinkPurpose(key);
  if (!purpose) notFound();
  const info = actions[purpose];
  async function submit() {
    "use server";
    if (!await accountRequest()) notFound();
    const result = await followAlertLink(key);
    return result ? completed[result] : "This link is no longer active.";
  }
  return <>
    <PublicHeader />
    <main><PublicSection>
      <h1>{info.title}</h1>
      <p>{info.text}</p>
      <AlertLinkForm action={submit} button={info.button} />
    </PublicSection></main>
  </>;
}
