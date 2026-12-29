"use server";

import { emailAddress, requestAccountLink, resetInput, signIn, signInInput, signupInput, useAccountLink } from "@mettles/core/accounts";
import { FreeCheckLimit, visitorAddress } from "@mettles/core/limits";
import { env } from "@mettles/core/providers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { reportError } from "../../instrumentation-node";
import { accountRequest, afterSignIn, writeSession } from "../auth-session";
import { addressFor, saveAddress } from "./auth-draft";
import type { AuthState } from "./auth-state";

const refused = { message: "Open this page again and try once more." };
const failedSignIn = "Check your email and password.";
const badEmail = "Enter a valid email address.";

function visitor(request: Headers): string {
  return visitorAddress(request.get("x-forwarded-for"));
}

function keepEmail(data: FormData): string {
  const raw = data.get("email");
  return typeof raw === "string" ? raw.slice(0, 254) : "";
}

async function requestLink(input: Parameters<typeof requestAccountLink>[0], request: Headers): Promise<void> {
  try {
    await requestAccountLink(input, visitor(request), work => {
      after(async () => {
        try {
          await work();
        } catch (error) {
          reportError(error, "POST");
        }
      });
    });
  } catch (error) {
    reportError(error, "POST");
  }
}

export async function submitSignup(_state: AuthState, data: FormData): Promise<AuthState> {
  const request = await accountRequest();
  if (!request) return refused;
  if (env().PAID_SIGNUP !== "1") redirect("/notify");
  const parsed = signupInput.safeParse({ email: data.get("email"), password: data.get("password") });
  if (!parsed.success) {
    const { fieldErrors } = parsed.error.flatten();
    return { email: keepEmail(data), emailError: fieldErrors.email && badEmail, passwordError: fieldErrors.password?.[0] };
  }
  await requestLink({ kind: "signup", ...parsed.data }, request);
  await saveAddress("signup", parsed.data.email);
  redirect("/signup/sent");
}

export async function submitSignIn(_state: AuthState, data: FormData): Promise<AuthState> {
  const request = await accountRequest();
  if (!request) return refused;
  const parsed = signInInput.safeParse({ email: data.get("email"), password: data.get("password") });
  if (!parsed.success) return { email: keepEmail(data), message: failedSignIn };
  let token;
  try {
    token = await signIn(parsed.data, visitor(request));
  } catch (error) {
    if (!(error instanceof FreeCheckLimit)) reportError(error, "POST");
  }
  if (!token) return { email: parsed.data.email, message: failedSignIn };
  await writeSession(token);
  redirect(afterSignIn(data.get("next")));
}

export async function submitForgot(_state: AuthState, data: FormData): Promise<AuthState> {
  const request = await accountRequest();
  if (!request) return refused;
  const parsed = emailAddress.safeParse(data.get("email"));
  if (!parsed.success) return { email: keepEmail(data), emailError: badEmail };
  await requestLink({ kind: "reset", email: parsed.data }, request);
  await saveAddress("forgot", parsed.data);
  redirect("/forgot/sent");
}

export async function submitResend(_state: AuthState, data: FormData): Promise<AuthState> {
  const request = await accountRequest();
  if (!request) return refused;
  if (env().PAID_SIGNUP !== "1") redirect("/notify");
  const saved = await addressFor("signup");
  const parsed = emailAddress.safeParse(data.get("email") ?? saved);
  if (!parsed.success) return { email: keepEmail(data), emailError: badEmail };
  await requestLink({ kind: "resend", email: parsed.data }, request);
  if (data.has("email")) {
    await saveAddress("signup", parsed.data);
    redirect("/signup/sent");
  }
  return { sent: true };
}

export async function submitVerify(_state: AuthState, data: FormData): Promise<AuthState> {
  const request = await accountRequest();
  if (!request) return refused;
  const key = data.get("key");
  if (typeof key !== "string") redirect("/verify");
  let result;
  try {
    result = await useAccountLink(key, "confirm", visitor(request));
  } catch (error) {
    if (!(error instanceof FreeCheckLimit)) reportError(error, "POST");
    return { message: "We couldn't confirm this link. Try again in a moment." };
  }
  redirect(result.state === "confirmed" ? "/signin" : "/verify");
}

export async function submitReset(_state: AuthState, data: FormData): Promise<AuthState> {
  const request = await accountRequest();
  if (!request) return refused;
  const parsed = resetInput.safeParse({ key: data.get("key"), password: data.get("password"), again: data.get("again") });
  if (!parsed.success) {
    const { fieldErrors } = parsed.error.flatten();
    if (fieldErrors.key) redirect("/reset");
    return { passwordError: fieldErrors.password?.[0], againError: fieldErrors.again && "Enter the same password twice." };
  }
  let result;
  try {
    result = await useAccountLink(parsed.data.key, "reset", visitor(request), parsed.data.password);
  } catch (error) {
    if (!(error instanceof FreeCheckLimit)) reportError(error, "POST");
    return { message: "We couldn't save this password. Try again in a moment." };
  }
  if (result.state !== "reset") redirect("/reset");
  await writeSession(result.session);
  redirect("/app");
}
