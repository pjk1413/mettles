import { accountLinkIsActive } from "@mettles/core/accounts";
import { Button } from "@mettles/ui";
import { AuthFrame } from "../auth-frame";
import { confirmNewEmail } from "./actions";

export const metadata = { title: "Confirm your new email | Mettles", robots: { index: false, follow: false } };

export default async function ConfirmEmail({ searchParams }: { searchParams: Promise<{ key?: string; message?: string }> }) {
  const { key, message } = await searchParams;
  if (!await accountLinkIsActive(key, "email-change")) return <AuthFrame headline="Account" title="This link has expired">
    <p>Send a new email confirmation from Account.</p><a href="/app/settings/account">Open Account</a>
  </AuthFrame>;
  return <AuthFrame headline="Account" title="Confirm your new email">
    <p>Confirm this address to use it the next time you sign in.</p>
    {message === "retry" && <p role="alert">We couldn’t confirm the address just now. Try again.</p>}
    {message === "limited" && <p role="alert">Too many tries. Wait a few minutes and try again.</p>}
    <form action={confirmNewEmail.bind(null, key!)}><Button type="submit">Confirm new email</Button></form>
  </AuthFrame>;
}
