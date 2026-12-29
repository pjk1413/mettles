import { localCheckout, plans } from "@mettles/core/billing";
import { env } from "@mettles/core/providers";
import { Button } from "@mettles/ui";
import { notFound, redirect } from "next/navigation";
import { billingViewer, paymentAmount } from "../../../billing-viewer";
import { payLocally } from "../../actions";

export default async function LocalCheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  if (env().FAKE_SERVICES !== "1") notFound();
  if (env().PAID_SIGNUP !== "1") redirect("/notify");
  const { workspaceId } = await billingViewer("/plan");
  const { id } = await params;
  const checkout = await localCheckout(workspaceId, id);
  if (!checkout) notFound();
  return (
    <section className="choose-plan">
      <h1>Fake checkout</h1>
      <p>{plans[checkout.plan].name} · {paymentAmount(checkout.amountCents)} a month</p>
      <form action={payLocally.bind(null, id)}><Button>Confirm fake payment</Button></form>
    </section>
  );
}
