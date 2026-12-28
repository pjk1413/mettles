import { pageMetadata } from "../../public-pages";
import { guides } from "../guides/content";
import { MailGuide } from "../guides/mail-guide";

export const metadata = pageMetadata(guides.DKIM.path);

export default function DKIMGuide() {
  return <MailGuide type="DKIM" />;
}
