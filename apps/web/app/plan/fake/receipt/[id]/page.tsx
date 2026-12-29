import { localCheckout, plans } from "@mettles/core/billing";
import { env } from "@mettles/core/providers";
import { notFound } from "next/navigation";
import { billingViewer, paymentAmount, paymentDate } from "../../../../billing-viewer";

export default async function LocalReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  if (env().FAKE_SERVICES !== "1") notFound();
  const { workspace } = await billingViewer("/app/settings/billing");
  const { id } = await params;
  const checkout = await localCheckout(workspace.id, id);
  if (!checkout?.paidAt) notFound();
  return (
    <section className="choose-plan">
      <h1>Fake receipt</h1>
      <p>{plans[checkout.plan].name} · {paymentAmount(checkout.amountCents)}</p>
      <p>{paymentDate(checkout.paidAt, workspace.timeZone, "numeric")}</p>
      <a href="/app/settings/billing">Back to Billing</a>
    </section>
  );
}
