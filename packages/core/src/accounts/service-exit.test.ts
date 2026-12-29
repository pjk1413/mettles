import { randomBytes, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { alertLinkPurpose } from "../alerts";
import { addRecipient, confirmRecipient } from "../alerts/repo";
import { makeAlertLink } from "../alerts/service-links";
import { subscriptions } from "../billing/schema";
import { configureWebhook, queueIntegrations, sendIntegrations } from "../integrations";
import { createJob, pingJob } from "../jobs";
import { jobs } from "../jobs/schema";
import { queueEmail } from "../outbox";
import { messages } from "../outbox/schema";
import { checkDigest, db, env, now, resetClock, seal, setClock } from "../providers";
import { fakeAuth } from "../providers/auth-fake";
import { fakePayments } from "../providers/payment-fake";
import { createReport, readClientReport, reportList } from "../reports";
import { addSites, listSites } from "../sites";
import { ensureWorkspace } from "../workspaces";
import { accountLinkIsActive, changeAccountPassword, confirmEmailChange, deleteWorkspaceAccount, exportWorkspaceAccount, retryAuthDeletions,
  sessionUser, signIn, useAccountLink } from "./index";
import { addEmailLink, createUser, removeAccount } from "./repo";
import { authDeletions } from "./schema";
import { newSession } from "./service-session";

const start = new Date("2040-01-01T09:00:00Z");
const password = "fixture password before exit";
const privateHook = "https://beta.example/receive-mettles?fixture=private";
type FixtureAccount = {
  account: Awaited<ReturnType<typeof createUser>>;
  workspace: Awaited<ReturnType<typeof ensureWorkspace>>;
  session: string;
  email: string;
};
let at: Date;
let people: FixtureAccount[];

async function accountFixture(): Promise<FixtureAccount> {
  const email = `${randomUUID()}@example.test`;
  const generated = await fakeAuth.generateLink({ kind: "signup", email, password });
  const auth = await fakeAuth.verifyOtp(generated!.token, "confirm");
  const account = await createUser(auth!.id, email, now());
  const workspace = await ensureWorkspace(account.id);
  const session = await newSession(account.id);
  const person = { account, workspace, session, email };
  people.push(person);
  return person;
}

async function paid(person: FixtureAccount) {
  const workspaceId = person.workspace.id;
  const customerId = await fakePayments.customer(workspaceId);
  const checkout = await fakePayments.checkout({
    workspaceId, customerId, plan: "agency", amountCents: 14900, previousId: null,
    successUrl: "http://localhost/plan/done", cancelUrl: "http://localhost/plan",
  });
  await fakePayments.completeCheckout(checkout.id, workspaceId);
  const expires = new Date(now().getTime() + 30 * 86_400_000);
  await db().insert(subscriptions).values({
    workspaceId, providerId: checkout.id, providerCreatedAt: now(), plan: "agency", status: "active", paidThrough: expires, periodEnd: expires,
  });
  return checkout.id;
}

async function customerData(person: FixtureAccount, domain = "alpha.example") {
  const workspaceId = person.workspace.id;
  await addSites(workspaceId, domain);
  const [site] = await listSites(workspaceId);
  const job = await createJob(workspaceId, {
    name: "Private backup", siteId: site!.id, frequency: "daily", time: "02:00", weekday: 1, monthDay: 1, grace: 30,
  });
  if (job.state !== "created") throw new Error("Fixture job missing.");
  const report = await createReport(workspaceId, { siteId: site!.id, sections: ["mail"] });
  if (report.state !== "created") throw new Error("Fixture report missing.");
  const [listing] = await reportList(workspaceId);
  const recipient = await addRecipient(workspaceId, person.email, now());
  const alert = await makeAlertLink(workspaceId, recipient.id, "confirm");
  await confirmRecipient(workspaceId, recipient.id, now());
  const configured = await configureWebhook(workspaceId, privateHook);
  expect(configured.state).toBe("saved");
  await queueIntegrations(workspaceId, [{
    sourceId: `${site!.id}/fixture`, urgent: true, href: new URL("/app/sites/" + domain, env().WEB_URL).href,
    event: { id: randomUUID(), event: "issue.opened", domain, tool: "mail", title: "Private detail", before: [], after: [] },
  }]);
  await queueEmail(`alert/${recipient.id}/fixture`, "alert", {
    to: person.email, subject: "Pending fixture", text: "private delivery payload", html: "",
  }, undefined, { workspaceId });
  return {
    siteId: site!.id, job, reportId: report.id, reportKey: listing!.href.split("/").at(-1)!,
    alertKey: alert.split("/").at(-1)!, recipientId: recipient.id,
  };
}

async function publicTables() {
  return db().execute<{ tablename: string }>(sql`select tablename from pg_tables where schemaname = 'public' order by tablename`);
}

async function scanForDeletedIds(ids: string[]) {
  for (const { tablename } of await publicTables()) {
    const conditions = ids.map(id => sql`position(${id} in to_jsonb(entry)::text) > 0`);
    const [result] = await db().execute<{ count: number }>(sql`
      select count(*)::int as count from "public".${sql.identifier(tablename)} entry
      where ${sql.join(conditions, sql` or `)}
    `);
    expect(result?.count, tablename).toBe(0);
  }
}

beforeEach(() => {
  at = start;
  people = [];
  setClock(() => at);
});
afterEach(async () => {
  vi.restoreAllMocks();
  for (const person of people) {
    await fakePayments.deleteWorkspace(person.workspace.id);
    await removeAccount(person.account.id);
    await fakeAuth.deleteUser(person.account.authId);
    await db().delete(authDeletions).where(eq(authDeletions.authId, person.account.authId));
  }
  resetClock();
});

it("inventories every workspace-owned table and exports safe fields for only the authenticated owner", async () => {
  const first = await accountFixture();
  const second = await accountFixture();
  await paid(first);
  await paid(second);
  const fixture = await customerData(first);
  await customerData(second, "gamma.example");
  const exported = await exportWorkspaceAccount(first.workspace.id, first.account.id);
  const owned = await db().execute<{ name: string }>(sql`
    with recursive owned(rel) as (
      select oid from pg_class where oid in ('public.users'::regclass, 'public.workspaces'::regclass)
      union
      select fk.conrelid from pg_constraint fk join owned on owned.rel = fk.confrelid where fk.contype = 'f'
    )
    select c.relname as name from pg_class c join owned on owned.rel = c.oid
      join pg_namespace ns on ns.oid = c.relnamespace where ns.nspname = 'public'
    union
    select table_name as name from information_schema.columns where table_schema = 'public' and table_name <> 'auth_deletions'
      and column_name in ('workspace_id','user_id','auth_id','owner_id')
    union select 'fake_auth_users'
  `);
  expect(Object.keys(exported!.tables).sort()).toEqual(owned.map(row => row.name).sort());
  const text = JSON.stringify(exported);
  expect(text).toContain(first.email);
  expect(text).toContain("alpha.example");
  expect(text).toContain("Private backup");
  for (const withheld of [second.email, "gamma.example", second.workspace.id, fixture.job.key, fixture.reportKey, fixture.alertKey,
    privateHook, first.session, password, "private delivery payload", "passwordDigest", "sealedKey", "providerToken", "keyDigest"]) {
    expect(text).not.toContain(withheld);
  }
  expect(await exportWorkspaceAccount(first.workspace.id, second.account.id)).toBeNull();
});

it("requires the typed email, cancels before deleting, and preserves all data when cancellation fails", async () => {
  const person = await accountFixture();
  const checkout = await paid(person);
  const data = await customerData(person);
  let beforeCancel: unknown;
  const cancel = vi.spyOn(fakePayments, "stopForDeletion").mockImplementationOnce(async () => {
    beforeCancel = { session: await sessionUser(person.session), report: await readClientReport(data.reportKey) };
    throw new Error("fixture payment unavailable");
  });
  expect(await deleteWorkspaceAccount(person.workspace.id, person.account.id, "wrong@example.test")).toBe("email");
  expect(cancel).not.toHaveBeenCalled();
  expect(await deleteWorkspaceAccount(person.workspace.id, person.account.id, person.email)).toBe("payment");
  expect(cancel).toHaveBeenCalledWith(checkout, null);
  expect(beforeCancel).toMatchObject({ session: { id: person.account.id }, report: { domain: "alpha.example" } });
  expect(await sessionUser(person.session)).toBeTruthy();
  expect(await readClientReport(data.reportKey)).toBeTruthy();
  expect(await fakeAuth.signIn(person.email, password)).toBeTruthy();
  expect(await db().select().from(authDeletions)).toEqual([]);
});

it("removes owned rows and every capability, while another workspace and the same email can work afterward", async () => {
  const person = await accountFixture();
  const other = await accountFixture();
  await paid(other);
  const payment = await paid(person);
  const active = await customerData(person);
  const kept = await customerData(other, "gamma.example");
  const cancel = vi.spyOn(fakePayments, "stopForDeletion");
  expect(await pingJob(active.job.key)).toBe("ok");
  expect(await alertLinkPurpose(active.alertKey)).toBe("confirm");
  expect(await deleteWorkspaceAccount(person.workspace.id, person.account.id, person.email)).toBe("deleted");
  expect(cancel).toHaveBeenCalledWith(payment, null);
  expect(await fakePayments.subscription(payment)).toBeNull();
  expect(await fakeAuth.signIn(person.email, password)).toBeNull();
  expect(await sessionUser(person.session)).toBeUndefined();
  expect(await pingJob(active.job.key)).toBe("missing");
  expect(await alertLinkPurpose(active.alertKey)).toBeNull();
  expect(await readClientReport(active.reportKey)).toBeNull();
  expect(await readClientReport(kept.reportKey)).toMatchObject({ domain: "gamma.example" });
  expect(await db().select().from(messages).where(eq(messages.workspaceId, person.workspace.id))).toEqual([]);
  expect(await db().select().from(jobs).where(eq(jobs.id, kept.job.jobId))).toHaveLength(1);
  await scanForDeletedIds([person.workspace.id, person.account.id, person.account.authId, active.reportId,
    active.siteId, active.recipientId, active.job.jobId, payment]);
  const again = await fakeAuth.generateLink({ kind: "signup", email: person.email, password });
  expect(again?.identity.id).not.toBe(person.account.authId);
  expect(again?.identity.email).toBe(person.email);
  if (again) await fakeAuth.deleteUser(again.identity.id);
});

it("retries Auth deletion without reactivating a locally deleted workspace", async () => {
  const person = await accountFixture();
  await paid(person);
  const data = await customerData(person);
  const auth = vi.spyOn(fakeAuth, "deleteUser").mockRejectedValueOnce(new Error("fake provider retry"));
  expect(await deleteWorkspaceAccount(person.workspace.id, person.account.id, person.email)).toBe("deleted");
  expect(auth).toHaveBeenCalledTimes(1);
  expect(await fakeAuth.signIn(person.email, password)).toBeTruthy();
  expect(await signIn({ email: person.email, password }, "192.0.2.212")).toBeNull();
  expect(await sessionUser(person.session)).toBeUndefined();
  expect(await pingJob(data.job.key)).toBe("missing");
  expect(await retryAuthDeletions()).toBe(0);
  at = new Date(start.getTime() + 60_000);
  expect(await retryAuthDeletions()).toBe(1);
  expect(await retryAuthDeletions()).toBe(0);
  expect(auth).toHaveBeenCalledTimes(2);
  expect(await fakeAuth.signIn(person.email, password)).toBeNull();
  await scanForDeletedIds([person.workspace.id, person.account.id, person.account.authId]);
  expect(await sendIntegrations()).toBe(0);
});

it("rejects a provider sign-in assertion held until after Auth cleanup finishes", async () => {
  const person = await accountFixture();
  vi.spyOn(fakeAuth, "deleteUser").mockRejectedValueOnce(new Error("fake provider retry"));
  expect(await deleteWorkspaceAccount(person.workspace.id, person.account.id, person.email)).toBe("deleted");
  at = new Date(start.getTime() + 60_000);
  let release = () => {};
  let started = () => {};
  const hold = new Promise<void>(resolve => { release = resolve; });
  const captured = new Promise<void>(resolve => { started = resolve; });
  const original = fakeAuth.signIn;
  vi.spyOn(fakeAuth, "signIn").mockImplementationOnce(async (...args) => {
    const identity = await original(...args);
    started();
    await hold;
    return identity;
  });
  const signingIn = signIn({ email: person.email, password }, "192.0.2.213");
  try {
    await captured;
    expect(await retryAuthDeletions()).toBe(1);
  } finally {
    release();
  }
  expect(await signingIn).toBeNull();
  await scanForDeletedIds([person.workspace.id, person.account.id, person.account.authId]);
});

it.each(["password change", "password reset"] as const)("expires a pending email confirmation after a %s", async operation => {
  const person = await accountFixture();
  const email = `${randomUUID()}@example.test`;
  const key = randomBytes(32).toString("base64url");
  const digest = checkDigest("account-link", key);
  const expires = new Date(now().getTime() + 3_600_000);
  await addEmailLink(digest, person.account.id, "email-change", seal(`email-change:${digest}`, email), expires);
  expect(await accountLinkIsActive(key, "email-change")).toBe(true);
  const updated = "fixture changed my password";
  if (operation === "password change") {
    expect((await changeAccountPassword(person.account.id, {
      current: password, password: updated, again: updated,
    }, "192.0.2.214")).state).toBe("saved");
  } else {
    const generated = await fakeAuth.generateLink({ kind: "reset", email: person.email });
    const resetKey = randomBytes(32).toString("base64url");
    const resetDigest = checkDigest("account-link", resetKey);
    await addEmailLink(resetDigest, person.account.id, "reset", seal(`account-link:${resetDigest}`, generated!.token), expires);
    expect((await useAccountLink(resetKey, "reset", "192.0.2.214", updated)).state).toBe("reset");
  }
  expect(await sessionUser(person.session)).toBeUndefined();
  expect(await accountLinkIsActive(key, "email-change")).toBe(false);
  expect(await confirmEmailChange(key, "192.0.2.214")).toBe("expired");
  expect(await fakeAuth.signIn(person.email, updated)).toBeTruthy();
  expect(await fakeAuth.signIn(email, updated)).toBeNull();
});
