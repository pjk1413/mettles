import { AccountForm } from "../auth-form";
import { AuthFrame } from "../auth-frame";

export const metadata = { title: "Reset your password | Mettles" };

export default function Forgot() {
  return (
    <AuthFrame headline="It happens. Let's get you back in." title="Reset your password">
      <p>Enter your email and we&apos;ll send you a link.</p>
      <AccountForm mode="forgot" />
      <div className="auth-links"><a href="/signin">Back to sign in</a></div>
    </AuthFrame>
  );
}
