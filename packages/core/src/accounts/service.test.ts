import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { db, resetClock, setClock } from "../providers";
import { fakeAuth } from "../providers/auth-fake";
import * as provider from "../providers/mail";
import { accountLinkIsActive, requestAccountLink, sessionUser, signIn, useAccountLink } from "./index";
import { emailLinks, sessions, users } from "./schema";
import { passwordInput } from "./types";

vi.mock("../providers/env", async original => {
  const actual = await original<typeof import("../providers/env")>();
  return { ...actual, env: () => ({ ...actual.env(), PAID_SIGNUP: "1" }) };
});

const initial = Date.parse("2030-04-03T10:00:00Z");
const visitor = "192.0.2.21";
const password = "a sample account password";
const resetPassword = "a replacement account password";

function sentMail() {
  const sent: provider.Email[] = [];
  vi.spyOn(provider, "mailProvider").mockReturnValue({ send: async (_key, email) => { sent.push(email); } });
  return sent;
}

function keyFrom(email: provider.Email): string {
  const href = email.text.match(/https?:\/\/[^\s]+/u)?.[0];
  expect(href).toBeTruthy();
  return new URL(href!).searchParams.get("key")!;
}

afterEach(() => { resetClock(); vi.restoreAllMocks(); });

it("expires a link at one hour, leaves it unchanged on read, and consumes a fresh one only once", async () => {
  const email = `${randomUUID()}@example.test`;
  const sent = sentMail();
  setClock(() => new Date(initial));
  await requestAccountLink({ kind: "signup", email, password }, visitor);
  expect(sent).toHaveLength(1);
  const first = keyFrom(sent[0]!);
  const [user] = await db().select().from(users).where(eq(users.email, email));
  expect(user!.confirmedAt).toBeNull();
  expect(JSON.stringify(await db().select().from(emailLinks).where(eq(emailLinks.userId, user!.id)))).not.toContain(first);
  setClock(() => new Date(initial + 3_599_999));
  expect(await accountLinkIsActive(first, "confirm")).toBe(true);
  setClock(() => new Date(initial + 3_600_000));
  expect(await accountLinkIsActive(first, "confirm")).toBe(false);
  expect(await useAccountLink(first, "confirm", visitor)).toEqual({ state: "expired" });
  await requestAccountLink({ kind: "resend", email }, visitor);
  expect(sent).toHaveLength(2);
  const second = keyFrom(sent[1]!);
  expect(await accountLinkIsActive(second, "confirm")).toBe(true);
  const outcomes = await Promise.all([useAccountLink(second, "confirm", visitor), useAccountLink(second, "confirm", visitor)]);
  expect(outcomes.map(outcome => outcome.state).sort()).toEqual(["confirmed", "expired"]);
  expect(await accountLinkIsActive(second, "confirm")).toBe(false);
});

it("rotates every web session after reset and preserves only the fresh 30-day session", async () => {
  const email = `${randomUUID()}@example.test`;
  const sent = sentMail();
  setClock(() => new Date(initial));
  await requestAccountLink({ kind: "signup", email, password }, visitor);
  await useAccountLink(keyFrom(sent[0]!), "confirm", visitor);
  const old = await signIn({ email, password }, visitor);
  const other = await signIn({ email, password }, visitor);
  expect(old).toMatch(/^[\w-]{43}$/u);
  expect(await sessionUser(old)).toMatchObject({ email });
  expect(await sessionUser(other)).toMatchObject({ email });
  await requestAccountLink({ kind: "reset", email }, visitor);
  const reset = keyFrom(sent[1]!);
  expect(await accountLinkIsActive(reset, "reset")).toBe(true);
  expect(await sessionUser(old)).toMatchObject({ email });
  const result = await useAccountLink(reset, "reset", visitor, resetPassword);
  expect(result.state).toBe("reset");
  if (result.state !== "reset") throw new Error("No reset session.");
  expect(await sessionUser(old)).toBeUndefined();
  expect(await sessionUser(other)).toBeUndefined();
  expect(await sessionUser(result.session)).toMatchObject({ email });
  expect(await useAccountLink(reset, "reset", visitor, password)).toEqual({ state: "expired" });
  expect(await signIn({ email, password }, visitor)).toBeNull();
  const user = await sessionUser(result.session);
  const rows = await db().select().from(sessions).where(eq(sessions.userId, user!.id));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ expiresAt: new Date(initial + 30 * 86_400_000) });
  expect(rows[0]?.keyHash).not.toBe(result.session);
  setClock(() => new Date(initial + 30 * 86_400_000));
  expect(await sessionUser(result.session)).toBeUndefined();
}, 12_000);

it("limits address and visitor attempts without storing either input in rate-limit rows", async () => {
  const { sql } = await import("drizzle-orm");
  const { reserveAccountAttempt } = await import("../limits");
  const address = "192.0.2.79";
  const email = "limits@example.test";
  setClock(() => new Date(initial));
  for (const kind of ["signup", "signin", "reset"] as const) {
    for (let attempt = 0; attempt < 5; attempt++) await reserveAccountAttempt(kind, address, email);
    await expect(reserveAccountAttempt(kind, "192.0.2.80", email)).rejects.toHaveProperty("retrySeconds", 900);
  }
  for (let attempt = 0; attempt < 7; attempt++) await reserveAccountAttempt("signin", address, `other-${attempt}@example.test`);
  await expect(reserveAccountAttempt("signin", address, "another@example.test")).rejects.toHaveProperty("retrySeconds", 900);
  const counters = JSON.stringify(await db().execute(sql`select key from rate_limits`));
  expect(counters).not.toContain(address);
  expect(counters).not.toContain(email);
});

it("admits the request without waiting for auth or mail when a response schedule is supplied", async () => {
  const email = `${randomUUID()}@example.test`;
  const sent = sentMail();
  const generate = vi.spyOn(fakeAuth, "generateLink");
  let afterResponse: (() => Promise<void>) | undefined;
  await requestAccountLink({ kind: "signup", email, password }, visitor, work => { afterResponse = work; });
  expect(afterResponse).toBeTypeOf("function");
  expect(generate).not.toHaveBeenCalled();
  expect(sent).toHaveLength(0);
  await afterResponse!();
  expect(generate).toHaveBeenCalledTimes(1);
  expect(sent).toHaveLength(1);
});

it("leaves no old session or reusable link if the password provider commits then loses the response", async () => {
  const email = `${randomUUID()}@example.test`;
  const sent = sentMail();
  setClock(() => new Date(initial));
  await requestAccountLink({ kind: "signup", email, password }, visitor);
  await useAccountLink(keyFrom(sent[0]!), "confirm", visitor);
  const old = await signIn({ email, password }, visitor);
  expect(await sessionUser(old)).toMatchObject({ email });
  await requestAccountLink({ kind: "reset", email }, visitor);
  const reset = keyFrom(sent[1]!);
  const change = fakeAuth.changePassword;
  vi.spyOn(fakeAuth, "changePassword").mockImplementationOnce(async (id, value) => {
    await change(id, value);
    throw new Error("The fake provider lost its response");
  });
  expect(await useAccountLink(reset, "reset", visitor, resetPassword)).toEqual({ state: "expired" });
  expect(await sessionUser(old)).toBeUndefined();
  expect(await accountLinkIsActive(reset, "reset")).toBe(false);
  expect(await signIn({ email, password: resetPassword }, visitor)).toMatch(/^[\w-]{43}$/u);
}, 12_000);

it("validates length in characters and bytes without a composition rule", () => {
  expect(passwordInput.safeParse("x".repeat(11)).success).toBe(false);
  expect(passwordInput.safeParse("x".repeat(12)).success).toBe(true);
  expect(passwordInput.safeParse("x".repeat(72)).success).toBe(true);
  expect(passwordInput.safeParse("🎸".repeat(11)).success).toBe(false);
  expect(passwordInput.safeParse("🎸".repeat(18)).success).toBe(true);
  expect(passwordInput.safeParse("🎸".repeat(19)).success).toBe(false);
});

it("applies the per-address budget to actual signup, forgot and sign-in requests", async () => {
  const email = `${randomUUID()}@example.test`;
  const sent = sentMail();
  setClock(() => new Date(initial));
  const attempts = Array.from({ length: 6 }, (_, index) => `192.0.2.${110 + index}`);
  await Promise.all(attempts.map(address => requestAccountLink({ kind: "signup", email, password }, address)));
  expect(sent).toHaveLength(5);
  const usable = await Promise.all(sent.map(mail => accountLinkIsActive(keyFrom(mail), "confirm")));
  expect(usable.filter(Boolean)).toHaveLength(1);
  const confirmation = keyFrom(sent[usable.indexOf(true)]!);
  expect(await useAccountLink(confirmation, "confirm", visitor)).toEqual({ state: "confirmed" });
  await Promise.all(attempts.map(address => requestAccountLink({ kind: "reset", email }, address)));
  expect(sent.filter(mail => mail.subject === "Choose a new password")).toHaveLength(5);
  for (const address of attempts.slice(0, 5)) expect(await signIn({ email, password: resetPassword }, address)).toBeNull();
  await expect(signIn({ email, password }, attempts[5]!)).rejects.toHaveProperty("retrySeconds", 900);
}, 12_000);
