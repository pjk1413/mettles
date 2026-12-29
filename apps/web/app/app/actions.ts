"use server";

import { endSession } from "@mettles/core/accounts";
import { redirect } from "next/navigation";
import { accountRequest, clearSession, readSession } from "../auth-session";

export async function signOut(): Promise<void> {
  if (!await accountRequest()) return;
  await endSession(await readSession());
  await clearSession();
  redirect("/signin");
}
