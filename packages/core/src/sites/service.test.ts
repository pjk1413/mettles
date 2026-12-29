import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { users } from "../accounts/schema";
import { workspaceUsage } from "../billing";
import { subscriptions } from "../billing/schema";
import { db, now } from "../providers";
import { ensureWorkspace } from "../workspaces";
import { addSites, listSites, previewSites, removeSites, SiteNotFound } from "./index";

async function paidWorkspace(plan: "solo" | "agency") {
  const [account] = await db().insert(users).values({ email: `${randomUUID()}@example.test`, authId: randomUUID() }).returning();
  const workspace = await ensureWorkspace(account!.id);
  const period = new Date(now().getTime() + 86_400_000);
  await db().insert(subscriptions).values({
    workspaceId: workspace.id, providerId: randomUUID(), providerCreatedAt: now(), plan, status: "active", paidThrough: period, periodEnd: period,
  });
  return workspace.id;
}

it("normalizes copied URLs, marks saved and duplicate lines, and suggests apparent corrections", async () => {
  const workspace = await paidWorkspace("agency");
  await addSites(workspace, "harborlight.example");
  const raw = "https://Harborlight.example/contact\nbrightwell.example\nBrightwell.example.\ncedar clinic\n\ninvalid";
  const preview = await previewSites(workspace, raw);
  expect(preview.lines).toEqual([
    { value: "https://Harborlight.example/contact", domain: "harborlight.example", status: "saved" },
    { value: "brightwell.example", domain: "brightwell.example", status: "ready" },
    { value: "Brightwell.example.", domain: "brightwell.example", status: "repeated" },
    { value: "cedar clinic", status: "invalid", reason: "This has a space in it.", suggestion: "cedarclinic.example" },
    { value: "invalid", status: "invalid", reason: "Include the ending.", suggestion: "invalid.example" },
  ]);
  expect(await addSites(workspace, raw)).toMatchObject({ added: 1 });
  expect((await listSites(workspace)).map(site => site.domain)).toEqual(["brightwell.example", "harborlight.example"]);
});

it("adds a complete 50-site batch and refuses a 51-line batch without inserting anything", async () => {
  const workspace = await paidWorkspace("agency");
  const domains = Array.from({ length: 51 }, (_, index) => `site-${index}.example`);
  expect(await addSites(workspace, domains.join("\n"))).toMatchObject({ added: 0, preview: { tooMany: true } });
  expect(await workspaceUsage(workspace)).toMatchObject({ sites: 0 });
  expect(await addSites(workspace, domains.slice(0, 50).join("\n"))).toMatchObject({ added: 50 });
  expect(await workspaceUsage(workspace)).toMatchObject({ sites: 50 });
  expect(await addSites(workspace, domains[50]!)).toMatchObject({ added: 0, preview: { room: 0 } });
});

it("fits a whole batch or none, including when two batches preview the same remaining space", async () => {
  const workspace = await paidWorkspace("solo");
  const domains = ["first.example", "second.example", "third.example", "fourth.example", "fifth.example", "sixth.example"];
  expect(await addSites(workspace, domains.join("\n"))).toMatchObject({ added: 0, preview: { room: 5 } });
  expect(await listSites(workspace)).toEqual([]);
  const results = await Promise.all([addSites(workspace, domains.slice(0, 3).join("\n")), addSites(workspace, domains.slice(3).join("\n"))]);
  expect(results.map(result => result.added).sort()).toEqual([0, 3]);
  expect(await workspaceUsage(workspace)).toMatchObject({ sites: 3 });
});

it("allows the same domain in separate workspaces and rolls back a mixed-ownership removal", async () => {
  const a = await paidWorkspace("solo");
  const b = await paidWorkspace("solo");
  await addSites(a, "northpine.example\nprivate.example");
  await addSites(b, "northpine.example");
  const firstA = (await listSites(a))[0]!;
  const own = (await listSites(b))[0]!;
  expect(firstA.domain).toBe(own.domain);
  expect(firstA.id).not.toBe(own.id);
  await expect(removeSites(b, [own.id, firstA.id])).rejects.toBeInstanceOf(SiteNotFound);
  expect(await listSites(b)).toEqual([own]);
  expect(await removeSites(a, (await listSites(a)).map(site => site.id))).toBe(2);
  expect(await listSites(a)).toEqual([]);
  expect(await listSites(b)).toEqual([own]);
});
