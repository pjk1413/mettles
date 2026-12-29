import { env } from "@mettles/core/providers";
import { redirect } from "next/navigation";
import { AccountForm } from "../auth-form";
import { AuthFrame } from "../auth-frame";

export const metadata = { title: "Create account | Mettles" };

export default function Signup() {
  if (env().PAID_SIGNUP !== "1") redirect("/notify");
  return (
    <AuthFrame headline="Put your sites on the board" title="Create your account"
      intro="Paste in your client list, and Watch starts with the next hourly check. Cancel any time."
      foot="Solo watches 5 sites for $12 a month. Agency watches 50 for $49.">
      <AccountForm mode="signup" />
      <p className="form-note">By creating an account you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p>
      <p>Already have one? <a href="/signin">Sign in</a></p>
    </AuthFrame>
  );
}
