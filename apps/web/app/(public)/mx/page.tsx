import { pageMetadata } from "../../public-pages";
import { guides } from "../guides/content";
import { MailGuide } from "../guides/mail-guide";

export const metadata = pageMetadata(guides.MX.path);

export default function MXGuide() {
  return <MailGuide type="MX" />;
}
