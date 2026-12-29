import { env } from "@mettles/core/providers";
import { redirect } from "next/navigation";
import { AccountForm } from "../../auth-form";
import { AuthFrame } from "../../auth-frame";

export const metadata = { title: "Request a new confirmation link | Mettles" };

export default function Resend() {
  if (env().PAID_SIGNUP !== "1") redirect("/notify");
  return (
    <AuthFrame headline="One click left" title="Request a new confirmation link">
      <p>Enter the email you used to sign up.</p>
      <AccountForm mode="resend" />
      <div className="auth-links"><a href="/signup">Back to account setup</a></div>
    </AuthFrame>
  );
}
