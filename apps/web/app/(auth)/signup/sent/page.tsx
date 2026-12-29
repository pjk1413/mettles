import { env } from "@mettles/core/providers";
import { redirect } from "next/navigation";
import { addressFor } from "../../auth-draft";
import { AccountForm } from "../../auth-form";
import { AuthFrame } from "../../auth-frame";

export const metadata = { title: "Check your inbox | Mettles" };

export default async function SignupSent() {
  if (env().PAID_SIGNUP !== "1") redirect("/notify");
  const email = await addressFor("signup");
  if (!email) redirect("/signup");
  return (
    <AuthFrame headline="One click left" title="Check your inbox">
      <p>We sent a link to <strong>{email}</strong>. Open it to confirm your email, and then choose a plan. It works for one hour.</p>
      <AccountForm mode="sent" />
      <div className="auth-links"><a href="/signup">Wrong address? Change it</a></div>
    </AuthFrame>
  );
}
