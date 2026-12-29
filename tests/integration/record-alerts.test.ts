import { once } from "node:events";
import { and, asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { checkerServer } from "../../apps/checker/src/server";
import { tick } from "../../apps/worker/src/tick";
import { addRecipient, confirmRecipient } from "../../packages/core/src/alerts/repo";
import { db, env, now, resetClock, setClock } from "../../packages/core/src/providers";
import * as mail from "../../packages/core/src/providers/mail";
import { addSites } from "../../packages/core/src/sites";
import { sites } from "../../packages/core/src/sites/schema";
import { issues, monitors } from "../../packages/core/src/watching/schema";
import { fixtureInternet } from "../fixtures/internet";
import { watchWorkspace } from "../setup/watch-workspace";

const domain = "alpha.example";
const minute = 60_000;
let time = Date.parse("2030-08-01T00:00:00Z");
let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
let checker: ReturnType<typeof checkerServer>;
let workspace: Awaited<ReturnType<typeof watchWorkspace>>;

beforeAll(async () => {
  vi.stubEnv("CHECKER_URL", "http://127.0.0.1:4419");
  fixture = await fixtureInternet();
  checker = checkerServer({ CHECKER_TOKEN: env().CHECKER_TOKEN, FAKE_SERVICES: "1" }, fixture.options);
  checker.listen(4419, "127.0.0.1");
  await once(checker, "listening");
});
afterAll(async () => {
  await new Promise<void>(resolve => checker.close(() => resolve()));
  await fixture.close();
  vi.unstubAllEnvs();
});
beforeEach(async () => {
  setClock(() => new Date(time));
  workspace = await watchWorkspace();
});
afterEach(async () => {
  await workspace.remove();
  resetClock();
  vi.restoreAllMocks();
});

function mx(priority: number) {
  fixture.dns(domain, "MX", { answers: [{ name: domain, type: "MX", data: { preference: priority, exchange: "." } }] });
}
function txt(name: string, ...values: string[]) {
  fixture.dns(name, "TXT", { answers: values.map(value => ({ name, type: "TXT" as const, data: [Buffer.from(value)] })) });
}
function ipv4(value: string) {
  fixture.dns(domain, "A", { answers: [{ name: domain, type: "A", data: value }] });
}
async function due(kind: "records") {
  const [monitor] = await db().select({ next: monitors.nextAt }).from(monitors)
    .where(and(eq(monitors.workspaceId, workspace.id), eq(monitors.kind, kind)));
  time = Math.max(time, monitor!.next.getTime());
  return tick();
}
const workspaceIssues = () => db().select().from(issues).where(eq(issues.workspaceId, workspace.id)).orderBy(asc(issues.signal));
const records = (values: string[]) => ({ type: "records", values });

it("confirms distinct mail and DNS changes with one issue per signal, before and after readings, and the correct urgency", async () => {
  const address = "watch-records-fixture@example.test";
  const recipient = await addRecipient(workspace.id, address, now());
  await confirmRecipient(workspace.id, recipient.id, now());
  const send = vi.fn<mail.MailProvider["send"]>().mockResolvedValue(undefined);
  vi.spyOn(mail, "mailProvider").mockReturnValue({ send });
  const selector = `s1._domainkey.${domain}`;
  const dmarc = `_dmarc.${domain}`;
  const setNs = (value: string) => fixture.dns(domain, "NS", { answers: [{ name: domain, type: "NS", data: value }] });
  const setAAAA = (value: string) => fixture.dns(domain, "AAAA", { answers: [{ name: domain, type: "AAAA", data: value }] });
  const setCname = (value: string) => fixture.dns(domain, "CNAME", { answers: [{ name: domain, type: "CNAME", data: value }] });
  const firstV6 = "2606:2800:220:1::1";
  const nextV6 = "2606:2800:220:1::2";
  const firstDkim = `v=DKIM1; k=ed25519; p=${Buffer.alloc(32, 1).toString("base64")}`;
  mx(0);
  setNs("ns1.example");
  txt(domain, "v=spf1 -all", "owner=first");
  txt(dmarc, "v=DMARC1; p=reject; rua=mailto:test@example.test");
  txt(selector, firstDkim);
  ipv4("93.184.216.34");
  setAAAA(firstV6);
  setCname("one.example");
  await addSites(workspace.id, domain);
  await db().update(sites).set({ dkimSelector: "s1" }).where(eq(sites.workspaceId, workspace.id));
  await tick();

  time += 60 * minute;
  mx(10);
  setNs("ns2.example");
  txt(domain, "v=spf1 +all", "owner=second");
  txt(dmarc);
  txt(selector, "v=DKIM1; p=");
  ipv4("93.184.216.55");
  setAAAA(nextV6);
  setCname("two.example");
  await tick();
  expect(await workspaceIssues()).toEqual([]);
  time += 4 * minute - 1;
  await tick();
  expect(await workspaceIssues()).toEqual([]);
  time += 1;
  await tick();
  const detected = await workspaceIssues();
  expect(detected.map(({ signal, urgency, before, after }) => [signal, urgency, before, after])).toEqual([
    ["a", "this_week", records(["93.184.216.34"]), records(["93.184.216.55"])],
    ["aaaa", "this_week", records([firstV6]), records([nextV6])],
    ["cname", "this_week", records(["one.example"]), records(["two.example"])],
    ["dkim", "this_week", records([firstDkim]), { ...records(["v=DKIM1; p="]), problem: "dkim_empty_key" }],
    ["dmarc", "this_week", records(["v=DMARC1; p=reject; rua=mailto:test@example.test"]), { ...records([]), problem: "dmarc_missing" }],
    ["mx", "now", records(["0 ."]), records(["10 ."])],
    ["ns", "now", records(["ns1.example"]), records(["ns2.example"])],
    ["spf", "this_week", records(["v=spf1 -all"]), { ...records(["v=spf1 +all"]), problem: "spf_all_open" }],
    ["txt", "this_week", records(["owner=first"]), records(["owner=second"])],
  ]);
  await due("records");
  expect((await workspaceIssues()).map(issue => issue.id)).toEqual(detected.map(issue => issue.id));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]?.[1]).toMatchObject({ to: address, subject: `Urgent: ${domain}` });
  const notice = send.mock.calls[0]![1].text;
  for (const value of ["The DKIM records changed", "The DMARC records changed", "ns2.example", "10 .", "93.184.216.55", nextV6, "two.example", "owner=second", "v=spf1 +all"]) {
    expect(notice).toContain(value);
  }
});
