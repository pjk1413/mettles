import { ButtonLink } from "@mettles/ui";
import { redirect } from "next/navigation";
import { addressFor } from "../../auth-draft";
import { AuthFrame } from "../../auth-frame";

export const metadata = { title: "Reset link sent | Mettles" };

export default async function ForgotSent() {
  const email = await addressFor("forgot");
  if (!email) redirect("/forgot");
  return (
    <AuthFrame headline="Check your inbox" title="A link is on its way">
      <p>If <strong>{email}</strong> has an account, we sent it a reset link. It works for one hour.</p>
      <p>Nothing there? Look in spam, or try another address.</p>
      <ButtonLink href="/forgot" variant="outline">Try another address</ButtonLink>
      <div className="auth-links"><a href="/signin">Back to sign in</a></div>
    </AuthFrame>
  );
}
