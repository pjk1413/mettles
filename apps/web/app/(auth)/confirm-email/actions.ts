"use server";

import { confirmEmailChange, privateKey } from "@mettles/core/accounts";
import { FreeCheckLimit, visitorAddress } from "@mettles/core/limits";
import { notFound, redirect } from "next/navigation";
import { accountRequest, clearSession, viewer } from "../../auth-session";

export async function confirmNewEmail(raw: string) {
  const request = await accountRequest();
  if (!request) notFound();
  const key = privateKey.safeParse(raw);
  if (!key.success) redirect("/confirm-email");
  const visitor = visitorAddress(request.get("x-forwarded-for"));
  let result: "expired" | "changed";
  try {
    result = await confirmEmailChange(key.data, visitor);
  } catch (error) {
    const message = error instanceof FreeCheckLimit ? "limited" : "retry";
    redirect(`/confirm-email?key=${encodeURIComponent(key.data)}&message=${message}`);
  }
  if (result === "expired") redirect("/confirm-email");
  if (!await viewer()) await clearSession();
  redirect("/signin?account=email-changed");
}
