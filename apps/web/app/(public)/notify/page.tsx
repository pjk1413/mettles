import { PublicHero, PublicSection } from "@mettles/ui";
import { NotifyForm } from "../forms";
import { pageMetadata } from "../../public-pages";

export const metadata = pageMetadata("/notify");

export default function Notify() {
  return (
    <>
      <PublicHero title="Be first when Watch opens">
        Paid plans aren&apos;t open yet. Leave your email and we&apos;ll write once, on the day they are.
      </PublicHero>
      <PublicSection><NotifyForm /></PublicSection>
    </>
  );
}
