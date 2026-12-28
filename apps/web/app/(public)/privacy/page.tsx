import { pendingText } from "@mettles/core";
import { LegalPage } from "../legal";
import { pageMetadata } from "../../public-pages";

export const metadata = pageMetadata("/privacy");

const sections = [
  ["What we keep", "Your email address, the domains, pages, forms and jobs you add, what our checks find, and your plan and payment status."],
  ["What we don't keep", "Card numbers. Our payment company, Stripe, handles those."],
  ["Who helps us run Mettles", "Google Cloud for hosting, Supabase for the database and sign-in, Resend for email, and Stripe for payments."],
  ["How long we keep it", `Shared results last 30 days. Change history follows your plan. Deleted accounts are removed from our live systems, and from backups within ${pendingText.backupPeriod}.`],
  ["Your choices", `You can download or delete your data from the Account page. For anything else, write to ${pendingText.supportEmail}.`],
  ["Changes to this policy", pendingText.policyChanges],
] as const;

export default function Privacy() {
  return <LegalPage title="Privacy policy" sections={sections} />;
}
