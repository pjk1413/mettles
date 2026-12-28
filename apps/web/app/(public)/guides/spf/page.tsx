import { pageMetadata } from "../../../public-pages";
import { guides } from "../content";
import { MailGuide } from "../mail-guide";

export const metadata = pageMetadata(guides.SPF.path);

export default function SPFGuide() {
  return <MailGuide type="SPF" />;
}
