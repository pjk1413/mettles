import { env } from "@mettles/core/providers";
import { Button, ButtonLink, PublicHero, PublicSection } from "@mettles/ui";
import { signOut } from "./actions";

export default function App() {
  return (
    <>
      <PublicHero title="Your account">You&apos;re signed in.</PublicHero>
      <PublicSection><p><a href="/app/settings/billing">Billing</a></p>
        <p><ButtonLink href={env().PAID_SIGNUP === "1" ? "/plan" : "/notify"}>{env().PAID_SIGNUP === "1" ? "Choose a plan" : "Tell me when it opens"}</ButtonLink></p>
        <form action={signOut}><Button type="submit">Sign out</Button></form></PublicSection>
    </>
  );
}
