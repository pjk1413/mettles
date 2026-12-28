import { ButtonLink, PublicHero, PublicSection } from "@mettles/ui";
import { pageMetadata } from "../../../public-pages";

export const metadata = pageMetadata("/notify/done");

export default function NotifyDone() {
  return (
    <>
      <PublicHero title="You're on the list">We&apos;ll email you once, when paid plans open.</PublicHero>
      <PublicSection className="notify-done">
        <h2 className="small-heading">While you wait</h2>
        <p>See what needs fixing on the sites you look after.</p>
        <ButtonLink href="/#check">Run free checks</ButtonLink>
      </PublicSection>
    </>
  );
}
