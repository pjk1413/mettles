import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchWorkspace } from "../../../../tests/setup/watch-workspace";
import { fixtureInboundEvent, signFixtureInbound } from "../../../../tools/fake-inbound";
import { addRecipient, confirmRecipient } from "../alerts/repo";
import { workspaceUsage } from "../billing";
import { messages } from "../outbox/schema";
import { ensureSiteProof } from "../proofs";
import { siteProofs } from "../proofs/schema";
import { checkDigest, db, now, resetClock, setClock, unseal } from "../providers";
import { addSites } from "../sites";
import { addForm, checkFormNow, editForm, formDetail, pauseForm, receiveFormMail, stopForm, watchForms } from "./index";
import { forms, formTests, inboundMessages } from "./schema";

const probe = vi.hoisted(() => ({ readFormPage: vi.fn(), sendFormTest: vi.fn() }));
vi.mock("../providers/checker", async importOriginal => ({
  ...await importOriginal<typeof import("../providers/checker")>(), ...probe,
}));

const domain = "alpha.example";
const address = "form-operator@example.test";
const secret = "whsec_" + Buffer.from("form-inbound-fixture-key-32bytes!!").toString("base64");
const fingerprint = "abcd".repeat(16);
const settings = { name: "Contact form", url: `https://${domain}/forms/basic`, time: "09:00", index: 0 };
const start = Date.parse("2040-01-01T08:00:00Z");
const minute = 60_000;
const receipts: string[] = [];
let time: Date;
let owner: Awaited<ReturnType<typeof watchWorkspace>>;
let spaces: Array<Awaited<ReturnType<typeof watchWorkspace>>>;
const at = (elapsed: number) => { time = new Date(start + elapsed); };
const outbox = () => db().select().from(messages).where(eq(messages.destination, address));

async function space(plan: "solo" | "agency" | "none" = "solo") {
  const result = await watchWorkspace(plan);
  spaces.push(result);
  if (plan !== "none") await addSites(result.id, domain);
  return result;
}

async function save() {
  const result = await addForm(owner.id, domain, settings);
  if (result.state !== "saved") throw new Error("Could not save form fixture.");
  return result.formId;
}

async function proof(status: "proved" | "lost" = "proved") {
  await ensureSiteProof(owner.id, domain);
  await db().update(siteProofs).set({ status, provedAt: now(), method: "dns" }).where(eq(siteProofs.workspaceId, owner.id));
}

function latest() {
  const call = probe.sendFormTest.mock.lastCall?.[0] as { address: string; key: string } | undefined;
  if (!call) throw new Error("No fixture submission was recorded.");
  return call;
}

function signed(to: string, key: string, received = now()) {
  const raw = fixtureInboundEvent(to, `Mettles test key: ${key}\nprivate lead body for fixture only`, received);
  const header = signFixtureInbound(raw, secret, Math.floor(now().getTime() / 1000));
  const digest = checkDigest("form-inbound", header["svix-id"]);
  receipts.push(digest);
  return { digest, body: Buffer.from(raw), headers: new Headers(header) };
}

async function deliver(to: string, key: string, received?: Date) {
  const event = signed(to, key, received);
  await receiveFormMail(event.body, event.headers);
  return event;
}

beforeEach(async () => {
  spaces = [];
  receipts.length = 0;
  vi.stubEnv("RESEND_WEBHOOK_SECRET", secret);
  at(0);
  setClock(() => time);
  probe.readFormPage.mockReset().mockResolvedValue({
    state: "read", forms: [{ index: 0, label: "Contact form", fields: [], fingerprint, reason: null }],
  });
  probe.sendFormTest.mockReset().mockResolvedValue({ state: "accepted", status: 200 });
  owner = await space();
  const recipient = await addRecipient(owner.id, address, now());
  await confirmRecipient(owner.id, recipient.id, now());
});

afterEach(async () => {
  for (const digest of receipts) await db().delete(inboundMessages).where(eq(inboundMessages.eventDigest, digest));
  await Promise.all(spaces.map(item => item.remove()));
  await db().delete(messages).where(eq(messages.destination, address));
  resetClock();
  vi.unstubAllEnvs();
});

it("prevents a send without proof or after proof ends and validates workspace ownership", async () => {
  const id = await save();
  const foreign = await space();
  expect(await checkFormNow(owner.id, domain, id)).toBe("paused");
  expect(await checkFormNow(foreign.id, domain, id)).toBe("missing");
  expect(await formDetail(foreign.id, domain, id)).toBeNull();
  expect(await editForm(foreign.id, domain, id, settings)).toEqual({ state: "missing" });
  expect(await stopForm(foreign.id, domain, id)).toBe(false);
  expect(probe.sendFormTest).not.toHaveBeenCalled();
  await proof();
  expect(await checkFormNow(owner.id, domain, id, "24:00")).toBe("invalid");
  expect(probe.sendFormTest).not.toHaveBeenCalled();
  expect(await checkFormNow(owner.id, domain, id)).toBe("waiting");
  at(minute);
  const { key, address: to } = latest();
  await deliver(to, key);
  expect((await formDetail(owner.id, domain, id))?.tests[0]?.status).toBe("arrived");
  await proof("lost");
  at(61 * minute);
  expect(await checkFormNow(owner.id, domain, id)).toBe("paused");
  expect(await watchForms()).toBe(0);
  expect(probe.sendFormTest).toHaveBeenCalledTimes(1);
});

it("serializes Solo and Agency limits, updates settings, pauses and removes owned forms", async () => {
  const agency = await space("agency");
  for (const [workspace, limit] of [[owner, 2], [agency, 20]] as const) {
    const results = await Promise.all(Array.from({ length: limit + 1 }, (_item, index) =>
      addForm(workspace.id, domain, { ...settings, name: `Contact form ${index}` })));
    expect(results.filter(result => result.state === "saved")).toHaveLength(limit);
    expect(results.filter(result => result.state === "limit")).toEqual([{ state: "limit", limit }]);
    expect((await workspaceUsage(workspace.id)).forms).toBe(limit);
  }
  const [row] = await db().select().from(forms).where(eq(forms.workspaceId, owner.id));
  await proof();
  expect(await editForm(owner.id, domain, row!.id, { ...settings, name: "Leads", time: "10:45" })).toEqual({ state: "saved" });
  expect(await pauseForm(owner.id, domain, row!.id, true)).toBe(true);
  expect(await checkFormNow(owner.id, domain, row!.id)).toBe("paused");
  expect((await formDetail(owner.id, domain, row!.id))?.form).toMatchObject({ name: "Leads", schedule: "10:45", pausedAt: now() });
  expect(await stopForm(owner.id, domain, row!.id)).toBe(true);
  expect((await workspaceUsage(owner.id)).forms).toBe(1);
  expect(await formDetail(owner.id, domain, row!.id)).toBeNull();
});

it("opens an issue only when both accepted attempts time out and closes it on a matching test", async () => {
  const id = await save();
  await proof();
  expect(await checkFormNow(owner.id, domain, id)).toBe("waiting");
  const first = latest();
  at(10 * minute - 1);
  expect(await watchForms()).toBe(0);
  expect((await formDetail(owner.id, domain, id))?.tests[0]?.status).toBe("waiting");
  at(10 * minute);
  expect(await watchForms()).toBe(0);
  expect((await formDetail(owner.id, domain, id))?.tests[0]?.status).toBe("missed");
  at(15 * minute - 1);
  expect(await watchForms()).toBe(0);
  expect(await outbox()).toEqual([]);
  at(15 * minute);
  expect(await watchForms()).toBe(1);
  expect(latest().key).not.toBe(first.key);
  await deliver(first.address, first.key, new Date(start + 10 * minute + 1));
  expect((await formDetail(owner.id, domain, id))?.tests[0]).toMatchObject({ attempt: 2, status: "waiting" });
  at(25 * minute - 1);
  expect(await watchForms()).toBe(0);
  expect(await outbox()).toEqual([]);
  at(25 * minute);
  expect(await watchForms()).toBe(0);
  expect((await formDetail(owner.id, domain, id))?.form.issueAt).toEqual(now());
  const [notice] = await outbox();
  expect(notice?.key).toMatch(/\/open$/u);
  const mail = JSON.parse(unseal(`email:${notice!.key}`, notice!.payload!));
  expect(mail).toMatchObject({ subject: `Urgent: ${domain} form leads aren’t arriving` });
  expect(mail.html).toContain("Open this form");
  await db().update(messages).set({ sentAt: now() }).where(eq(messages.key, notice!.key));
  at(26 * minute);
  expect(await checkFormNow(owner.id, domain, id)).toBe("waiting");
  const { key, address: to } = latest();
  await deliver(to, key);
  expect((await formDetail(owner.id, domain, id))?.form.issueAt).toBeNull();
  expect((await outbox()).map(message => message.key).sort()).toEqual([notice!.key.replace(/open$/u, "fixed"), notice!.key]);
});

it("refreshes the saved fingerprint if the site owner edits the form in place", async () => {
  const id = await save();
  await proof();
  expect(await checkFormNow(owner.id, domain, id)).toBe("waiting");
  const replacement = "dcba".repeat(16);
  probe.readFormPage.mockResolvedValueOnce({
    state: "read", forms: [{ index: 0, label: "Contact form", fields: [], fingerprint: replacement, reason: null }],
  });
  expect(await editForm(owner.id, domain, id, settings)).toEqual({ state: "saved" });
  const result = await formDetail(owner.id, domain, id);
  expect(result?.form).toMatchObject({ fingerprint: replacement, activeTestId: null, nextAttempt: 1 });
  expect(result?.tests[0]).toMatchObject({ status: "unavailable", reason: "The form settings changed." });
  at(minute);
  expect(await checkFormNow(owner.id, domain, id)).toBe("waiting");
  expect(probe.sendFormTest).toHaveBeenLastCalledWith(expect.objectContaining({ fingerprint: replacement }));
});

it("checks signature, address, time and key, deduplicates events, and retains no mail content", async () => {
  const id = await save();
  const other = await save();
  await proof();
  expect(await checkFormNow(owner.id, domain, id)).toBe("waiting");
  const { key, address: to } = latest();
  at(minute);
  const valid = signed(to, key);
  await expect(receiveFormMail(valid.body, new Headers())).rejects.toThrow("could not be verified");
  await expect(receiveFormMail(Buffer.concat([valid.body, Buffer.from(" ")]), valid.headers)).rejects.toThrow("could not be verified");
  await deliver(to, "defa".repeat(8));
  await deliver((await formDetail(owner.id, domain, other))!.form.address, key);
  await deliver(to, key, new Date(start - 1));
  at(11 * minute);
  await deliver(to, key);
  expect((await formDetail(owner.id, domain, id))?.tests[0]?.status).toBe("waiting");
  await expect(receiveFormMail(valid.body, valid.headers)).rejects.toThrow("could not be verified");
  const delayed = await deliver(to, key, new Date(start + 9 * minute));
  await receiveFormMail(delayed.body, delayed.headers);
  const [test] = await db().select().from(formTests).where(eq(formTests.formId, id));
  expect(test).toMatchObject({ status: "arrived", arrivedAt: new Date(start + 9 * minute), digest: checkDigest("form-attempt", key) });
  const [record] = await db().select().from(inboundMessages).where(eq(inboundMessages.eventDigest, delayed.digest));
  expect(record).toEqual({ eventDigest: delayed.digest, testId: test!.id, receivedAt: test!.arrivedAt, matched: true });
  expect(JSON.stringify({ test, record })).not.toContain("private lead");
  expect(JSON.stringify({ test, record })).not.toContain(key);
});

it("records couldn't test for an unavailable page and never repeats a reserved send after a lost acknowledgement", async () => {
  const id = await save();
  await proof();
  probe.sendFormTest.mockResolvedValueOnce({ state: "unavailable", reason: "We couldn’t load the form page." });
  expect(await checkFormNow(owner.id, domain, id)).toBe("unavailable");
  expect((await formDetail(owner.id, domain, id))?.tests[0]).toMatchObject({ status: "unavailable", reason: "We couldn’t load the form page." });
  at(minute);
  probe.sendFormTest.mockRejectedValueOnce(new Error("Fixture lost the response after the form received the request"));
  expect(await Promise.all([checkFormNow(owner.id, domain, id), checkFormNow(owner.id, domain, id)])).toEqual(
    expect.arrayContaining(["uncertain", "busy"]));
  expect(probe.sendFormTest).toHaveBeenCalledTimes(2);
  expect(await watchForms()).toBe(0);
  expect(await checkFormNow(owner.id, domain, id)).toBe("busy");
  at(11 * minute);
  expect(await watchForms()).toBe(0);
  at(16 * minute);
  expect(await watchForms()).toBe(0);
  expect(probe.sendFormTest).toHaveBeenCalledTimes(2);
  const result = await formDetail(owner.id, domain, id);
  expect(result?.tests[0]).toMatchObject({ status: "unavailable", reason: "We couldn’t confirm the submission." });
  expect(result?.form.issueAt).toBeNull();
  expect(await outbox()).toEqual([]);
});

it("retries a rejected submission after 15 minutes and alerts once after two rejections", async () => {
  const id = await save();
  await proof();
  probe.sendFormTest.mockResolvedValue({ state: "rejected", reason: "The site didn’t accept the test lead." });
  expect(await checkFormNow(owner.id, domain, id)).toBe("missed");
  expect((await formDetail(owner.id, domain, id))?.tests[0]).toMatchObject({ attempt: 1, status: "missed" });
  at(15 * minute - 1);
  expect(await watchForms()).toBe(0);
  expect(await outbox()).toHaveLength(0);
  at(15 * minute);
  expect(await watchForms()).toBe(1);
  expect(await watchForms()).toBe(0);
  expect((await formDetail(owner.id, domain, id))?.tests[0]).toMatchObject({ attempt: 2, status: "missed" });
  const [notice] = await outbox();
  const mail = JSON.parse(unseal(`email:${notice!.key}`, notice!.payload!));
  expect(mail.text).toContain("The site rejected at least one submission.");
  expect(mail.text).not.toContain("accepted two test leads");
  expect(await outbox()).toHaveLength(1);
});

it.each([11, 16, 26])("uses the provider arrival time when a timely first lead webhook lands at minute %s", async elapsed => {
  const id = await save();
  await proof();
  expect(await checkFormNow(owner.id, domain, id)).toBe("waiting");
  const first = latest();
  at(10 * minute);
  expect(await watchForms()).toBe(0);
  expect((await formDetail(owner.id, domain, id))?.tests[0]?.status).toBe("missed");
  if (elapsed > 15) {
    at(15 * minute);
    expect(await watchForms()).toBe(1);
  }
  if (elapsed > 25) {
    at(25 * minute);
    expect(await watchForms()).toBe(0);
    expect(await outbox()).toHaveLength(1);
  }
  at(elapsed * minute);
  const arrivedAt = new Date(start + 9 * minute);
  await deliver(first.address, first.key, arrivedAt);
  const detail = await formDetail(owner.id, domain, id);
  expect(detail?.tests.find(test => test.attempt === 1)).toMatchObject({ status: "arrived", arrivedAt });
  if (elapsed > 15) expect(detail?.tests[0]).toMatchObject({ attempt: 2, status: elapsed > 25 ? "missed" : "waiting" });
  expect(detail?.form.issueAt).toBeNull();
  at(Math.max(25, elapsed) * minute);
  expect(await watchForms()).toBe(0);
  expect((await outbox()).filter(row => row.payload)).toHaveLength(0);
});
