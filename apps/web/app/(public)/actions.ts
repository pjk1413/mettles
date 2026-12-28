"use server";

import { joinInput, joinLaunchList } from "@mettles/core/launch-list";
import { messageLength, sendSupportMessage, supportInput } from "@mettles/core/support";
import { redirect } from "next/navigation";
import { reportError } from "../../instrumentation-node";

export type NotifyState = { email?: string; sites?: string; emailError?: string; sitesError?: string };
export type SupportState = { email?: string; message?: string; emailError?: string; messageError?: string };

function field(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

export async function submitNotify(_state: NotifyState, data: FormData): Promise<NotifyState> {
  const email = field(data, "email").trim();
  const sites = field(data, "sites");
  const parsed = joinInput.safeParse({ email, sites: sites || undefined });
  if (!parsed.success) {
    const { fieldErrors } = parsed.error.flatten();
    return {
      email: email.slice(0, 254), sites,
      emailError: fieldErrors.email && "Enter a valid email address.",
      sitesError: fieldErrors.sites && "Choose one of the listed ranges.",
    };
  }
  try {
    await joinLaunchList(parsed.data);
  } catch (error) {
    reportError(error, "POST");
    redirect("/unavailable");
  }
  redirect("/notify/done");
}

export async function submitSupport(_state: SupportState, data: FormData): Promise<SupportState> {
  const email = field(data, "email").trim();
  const message = field(data, "message");
  const parsed = supportInput.safeParse({ email, message });
  if (!parsed.success) {
    const { fieldErrors } = parsed.error.flatten();
    return {
      email: email.slice(0, 254),
      message: message.slice(0, messageLength),
      emailError: fieldErrors.email && "Enter a valid email address.",
      messageError: fieldErrors.message && "Enter a message of 1 to 5,000 characters.",
    };
  }
  try {
    await sendSupportMessage(parsed.data);
  } catch (error) {
    reportError(error, "POST");
    redirect("/unavailable");
  }
  redirect("/support?sent=1");
}
