import { pageMetadata } from "../../public-pages";
import { guides } from "../guides/content";
import { MailGuide } from "../guides/mail-guide";

export const metadata = pageMetadata(guides.DMARC.path);

export default function DMARCGuide() {
  return <MailGuide type="DMARC" />;
}
