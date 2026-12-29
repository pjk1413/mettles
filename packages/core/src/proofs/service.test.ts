import type { ProofResult } from "@mettles/checks/proof";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchWorkspace } from "../../../../tests/setup/watch-workspace";
import { users } from "../accounts/schema";
import { messages } from "../outbox/schema";
import { db, now, resetClock, setClock, unseal } from "../providers";
import { addSites } from "../sites";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import { checkSiteProof, ensureSiteProof, isSiteProved, listProofs, siteProofView, watchProofs } from "./index";
import { siteProofs } from "./schema";

const { checker } = vi.hoisted(() => ({ checker: vi.fn() }));
vi.mock("../providers/checker", () => ({ readSiteProof: checker }));

const domain = "alpha.example";
const minute = 60_000;
const ten = 10 * minute;
const day = 24 * 60 * minute;
const week = 7 * day;
const anchor = Date.parse("2043-09-01T00:00:00Z");
let time: number;
let workspacesUsed: Array<Awaited<ReturnType<typeof watchWorkspace>> & { email: string }>;
let owner: Awaited<ReturnType<typeof paid>>;
let result: ProofResult;

async function paid(domains = domain) {
  const workspace = await watchWorkspace();
  const [user] = await db().select({ email: users.email }).from(users).innerJoin(workspaces, eq(workspaces.ownerId, users.id))
    .where(eq(workspaces.id, workspace.id));
  const entry = { ...workspace, email: user!.email };
  workspacesUsed.push(entry);
  await addSites(workspace.id, domains);
  return entry;
}

beforeEach(async () => {
  time = anchor;
  setClock(() => new Date(time));
  workspacesUsed = [];
  owner = await paid();
  result = { state: "missing" };
  checker.mockReset().mockImplementation(() => result);
});
afterEach(async () => {
  for (const workspace of workspacesUsed) {
    await db().delete(messages).where(eq(messages.destination, workspace.email));
    await workspace.remove();
  }
  resetClock();
});

async function row(workspaceId = owner.id, siteDomain = domain) {
  const [current] = await db().select({ proof: siteProofs }).from(siteProofs).innerJoin(sites, eq(sites.id, siteProofs.siteId))
    .where(and(eq(siteProofs.workspaceId, workspaceId), eq(sites.domain, siteDomain)));
  return current!.proof;
}

const ownerMail = () => db().select().from(messages).where(and(eq(messages.destination, owner.email), eq(messages.kind, "proof")));
const at = (offset: number) => new Date(anchor + offset);

it("uses a different value for the same domain in another workspace", async () => {
  const other = await paid(domain + "\nbeta.example");
  expect(await siteProofView(owner.id, domain)).toEqual({ domain, proof: null });
  expect(await listProofs(owner.id)).toEqual([]);
  expect(await watchProofs()).toBe(0);
  const [first, same, different] = await Promise.all([
    ensureSiteProof(owner.id, domain), ensureSiteProof(other.id, domain), ensureSiteProof(other.id, "beta.example"),
  ]);
  expect(first?.token).toMatch(/^[a-f0-9]{40}$/u);
  expect(new Set([first?.token, same?.token, different?.token]).size).toBe(3);
  expect(await ensureSiteProof(owner.id, domain)).toEqual(first);
  expect(await ensureSiteProof(owner.id, "beta.example")).toBeNull();
  expect(await checkSiteProof(owner.id, "beta.example")).toBe("missing_site");
  checker.mockImplementation((_domain: string, submitted: string) =>
    submitted === first!.token ? { state: "found", method: "dns" } : { state: "missing" });
  expect(await checkSiteProof(owner.id, domain)).toBe("proved");
  expect(await checkSiteProof(other.id, domain)).toBe("missing");
  expect(await isSiteProved(other.id, (await row()).siteId)).toBe(false);
  expect(await isSiteProved(other.id, (await row(other.id)).siteId)).toBe(false);
  expect(await listProofs(owner.id)).toMatchObject([{ domain, status: "proved", method: "dns" }]);
  expect(JSON.stringify(await listProofs(other.id))).not.toContain(first!.token);
});

it("runs each ten minutes within three days, stops after expiry, and can start again", async () => {
  await ensureSiteProof(owner.id, domain);
  expect(await watchProofs()).toBe(1);
  expect((await row()).nextAt).toEqual(at(ten));
  time += ten - 1;
  expect(await watchProofs()).toBe(0);
  time++;
  expect(await watchProofs()).toBe(1);
  expect(await ownerMail()).toEqual([]);
  time = anchor + 3 * day - ten;
  expect(await watchProofs()).toBe(1);
  expect((await row()).nextAt).toEqual(at(3 * day));
  time = anchor + 3 * day + 1;
  expect(await watchProofs()).toBe(1);
  expect(checker).toHaveBeenCalledTimes(3);
  expect(await row()).toMatchObject({ status: "expired", nextAt: null });
  time += day;
  expect(await watchProofs()).toBe(0);
  expect(await checkSiteProof(owner.id, domain)).toBe("missing");
  expect(await row()).toMatchObject({ status: "pending", startedAt: now(), nextAt: at(4 * day + ten + 1) });
});

it("keeps the ten-minute cadence when a check finishes after its scheduled slot starts", async () => {
  await ensureSiteProof(owner.id, domain);
  checker.mockImplementationOnce(() => {
    time += 1300;
    return { state: "missing" };
  });
  expect(await watchProofs()).toBe(1);
  expect((await row()).lastCheckedAt).toEqual(at(1300));
  expect((await row()).nextAt).toEqual(at(ten));
  time = anchor + ten;
  expect(await watchProofs()).toBe(1);
  expect((await row()).nextAt).toEqual(at(2 * ten));
});

it("emails once on scheduled proof, counts two weekly misses and closes the form-test gate", async () => {
  await ensureSiteProof(owner.id, domain);
  result = { state: "found", method: "file" };
  expect(await watchProofs()).toBe(1);
  const proof = await row();
  expect(proof).toMatchObject({ status: "proved", method: "file", nextAt: at(week), provedAt: at(0) });
  expect(await isSiteProved(owner.id, proof.siteId)).toBe(true);
  expect(await ownerMail()).toHaveLength(1);
  expect(await watchProofs()).toBe(0);

  result = { state: "missing" };
  time = anchor + week - minute;
  expect(await checkSiteProof(owner.id, domain)).toBe("missing");
  expect((await row()).firstMissAt).toBeNull();
  time = anchor + week;
  expect(await watchProofs()).toBe(1);
  expect((await row()).firstMissAt).toEqual(at(week));
  time = anchor + 2 * week - 1;
  expect(await watchProofs()).toBe(0);
  expect(await isSiteProved(owner.id, proof.siteId)).toBe(true);
  time++;
  expect(await watchProofs()).toBe(1);
  expect(await row()).toMatchObject({ status: "lost", nextAt: null });
  expect(await isSiteProved(owner.id, proof.siteId)).toBe(false);
  const mail = await ownerMail();
  expect(mail).toHaveLength(2);
  const proofNotice = JSON.parse(unseal(`email:${mail.find(item => item.key.includes("/lost/"))!.key}`,
    mail.find(item => item.key.includes("/lost/"))!.payload!));
  expect(proofNotice).toMatchObject({ subject: "Site proof lost: alpha.example" });
  expect(proofNotice.text).toContain("Form tests are paused.");
});

it("does not count a temporary failure and resets misses when the proof returns", async () => {
  await ensureSiteProof(owner.id, domain);
  result = { state: "found", method: "dns" };
  await watchProofs();
  time += week;
  result = { state: "missing" };
  await watchProofs();
  time += week;
  result = { state: "unknown" };
  await watchProofs();
  expect((await row()).status).toBe("proved");
  expect((await row()).firstMissAt).toEqual(at(week));
  time += week;
  result = { state: "found", method: "file" };
  await watchProofs();
  expect(await row()).toMatchObject({ status: "proved", method: "file", firstMissAt: null });
  expect(await ownerMail()).toHaveLength(1);
});

it("leases an in-progress check across workers and fences a stale result", async () => {
  await ensureSiteProof(owner.id, domain);
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const blocked = new Promise<void>(resolve => { started = resolve; });
  checker.mockImplementationOnce(async () => {
    started();
    await gate;
    return { state: "found", method: "file" };
  });
  const first = watchProofs();
  try {
    await blocked;
    expect(await watchProofs()).toBe(0);
    expect(await checkSiteProof(owner.id, domain)).toBe("busy");
    time += 6 * minute + 1;
    result = { state: "missing" };
    expect(await watchProofs()).toBe(1);
    expect(await row()).toMatchObject({ status: "pending", revision: 2 });
  } finally {
    release();
    await first;
  }
  expect(await ownerMail()).toEqual([]);
  expect((await row()).status).toBe("pending");
});
