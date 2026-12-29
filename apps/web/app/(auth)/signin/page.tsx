import { afterSignIn } from "../../auth-session";
import { AccountForm } from "../auth-form";
import { AuthFrame } from "../auth-frame";

export const metadata = { title: "Sign in | Mettles" };

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return (
    <AuthFrame headline="Welcome back to the workshop" title="Sign in">
      <AccountForm mode="signin" next={afterSignIn((await searchParams).next)} />
      <div className="auth-links"><a href="/forgot">Forgot your password?</a><a href="/signup">Create an account</a></div>
    </AuthFrame>
  );
}
