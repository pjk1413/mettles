import { accountLinkIsActive } from "@mettles/core/accounts";
import { AccountForm } from "../auth-form";
import { AuthFrame, ExpiredLink } from "../auth-frame";

export const metadata = { title: "Confirm your email | Mettles" };

export default async function Verify({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key } = await searchParams;
  if (!await accountLinkIsActive(key, "confirm")) return <ExpiredLink />;
  return (
    <AuthFrame headline="One click left" title="Confirm your email">
      <p>Press the button below to finish creating your Mettles account.</p>
      <AccountForm mode="verify" linkKey={key} />
    </AuthFrame>
  );
}
