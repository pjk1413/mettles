import { afterSignIn } from "../../auth-session";
import { AccountForm } from "../auth-form";
import { AuthFrame } from "../auth-frame";

export const metadata = { title: "Sign in | Mettles" };

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string; account?: string }> }) {
  const { next, account } = await searchParams;
  return (
    <AuthFrame headline="Welcome back to the workshop" title="Sign in">
      {account === "deleted" && <p role="status">Account deleted.</p>}
      {account === "email-changed" && <p role="status">Email changed. Sign in with the new address.</p>}
      {account === "password-retry" && <p role="alert">We couldn’t confirm the password change. Sign in again.</p>}
      <AccountForm mode="signin" next={afterSignIn(next)} />
      <div className="auth-links"><a href="/forgot">Forgot your password?</a><a href="/signup">Create an account</a></div>
    </AuthFrame>
  );
}
