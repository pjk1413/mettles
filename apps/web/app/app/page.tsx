import { Button, PublicHero, PublicSection } from "@mettles/ui";
import { signOut } from "./actions";

export default function App() {
  return (
    <>
      <PublicHero title="Your account">You&apos;re signed in.</PublicHero>
      <PublicSection><form action={signOut}><Button type="submit">Sign out</Button></form></PublicSection>
    </>
  );
}
