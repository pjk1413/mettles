import { pendingText } from "@mettles/core";
import { LegalPage } from "../legal";
import { pageMetadata } from "../../public-pages";

export const metadata = pageMetadata("/terms");

const sections = [
  ["What Mettles does", "It checks public records, web pages, forms and jobs you ask it to, and tells you what it finds. It can miss things, and it doesn't guarantee that a site or its email works."],
  ["What you agree to", "Only add sites you're responsible for, and only test forms on sites you control."],
  ["Paying and cancelling", `Plans renew each month until you cancel. Refunds: ${pendingText.refundPolicy}.`],
  ["Limits on our responsibility", pendingText.legalWording],
  ["Ending an account", pendingText.legalWording],
  ["Which law applies", pendingText.jurisdiction],
] as const;

export default function Terms() {
  return <LegalPage title="Terms of service" sections={sections} />;
}
