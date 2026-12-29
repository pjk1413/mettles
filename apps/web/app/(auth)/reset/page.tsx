import { accountLinkIsActive } from "@mettles/core/accounts";
import { AccountForm } from "../auth-form";
import { AuthFrame, ExpiredLink } from "../auth-frame";

export const metadata = { title: "Choose a new password | Mettles" };

export default async function Reset({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key } = await searchParams;
  if (!await accountLinkIsActive(key, "reset")) return <ExpiredLink reset />;
  return (
    <AuthFrame headline="Cut a new key" title="Choose a new password">
      <AccountForm mode="reset" linkKey={key} />
      <p className="form-note">This signs you out everywhere else.</p>
    </AuthFrame>
  );
}
