import type { LinkFinding, LinksResult } from "@mettles/checks/links";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { queueWatchAlerts, updateAlertSettings } from "../alerts";
import { addRecipient, confirmRecipient } from "../alerts/repo";
import { retryMessages } from "../outbox";
import { messages } from "../outbox/schema";
import { watchWorkspace } from "../../../../tests/setup/watch-workspace";
import { db, now, resetClock, setClock } from "../providers";
import { addSites } from "../sites";
import { checkWatchedLinkPage, decideLink, stopWatchingLinkPage, undoLinkChange, watchSiteDetail } from "../watching";
import { changes, issues, monitors } from "../watching/schema";
import { addLinkPage, linkPageView, linkSiteStats } from "./index";

const { checker } = vi.hoisted(() => ({ checker: vi.fn() }));
vi.mock("../providers/checker", () => ({ checkLinkPage: checker, callChecker: vi.fn().mockRejectedValue(new Error("Not part of this fixture")) }));
const domain = "alpha.example";
const day = 86_400_000;
const minute = 60_000;
let time: number;
let workspace: Awaited<ReturnType<typeof watchWorkspace>>;

beforeEach(async () => {
  time = Date.parse("2044-03-01T00:00:00Z");
  setClock(() => new Date(time));
  workspace = await watchWorkspace();
  expect(await addSites(workspace.id, domain)).toMatchObject({ added: 1 });
  checker.mockReset();
});
afterEach(async () => {
  await workspace.remove();
  await db().delete(messages).where(eq(messages.destination, "link-recovery@example.test"));
  resetClock();
});

function finding(path: string, status: LinkFinding["status"], code: string, final = path): LinkFinding {
  return {
    url: `https://${domain}${path}`, text: path.slice(1), status, code,
    statusCode: status === "pass" ? 200 : status === "problem" ? 404 : null,
    finalUrl: status === "pass" ? new URL(final, `https://${domain}`).href : null,
    finalDomain: status === "pass" ? new URL(final, `https://${domain}`).hostname : null,
  };
}

function response(url: string, entries: LinkFinding[]): LinksResult {
  const problems = entries.filter(row => row.status === "problem").length;
  return { pageUrl: url, status: problems ? "problem" : "pass", code: "links_checked", problems, limited: false, links: entries };
}

async function add(path: string, skip = "") {
  const result = await addLinkPage(workspace.id, domain, path, skip);
  expect(result.state).toBe("added");
  if (result.state !== "added") throw new Error("Fixture page was not added.");
  return result.page;
}

it("does not add the home page automatically, accepts skip paths and limits whole-page additions", async () => {
  expect((await linkPageView(workspace.id, domain))?.pages).toEqual([]);
  expect(await addLinkPage(workspace.id, domain, "http://other.example/", "")).toEqual({ state: "invalid" });
  expect(await addLinkPage(workspace.id, domain, "https://alpha.example:3005/", "")).toEqual({ state: "invalid" });
  const home = await add("/", "/logout\n/cart/add");
  expect(home).toMatchObject({ url: "https://alpha.example/", skip: ["https://alpha.example/logout", "https://alpha.example/cart/add"] });
  expect(await addLinkPage(workspace.id, domain, "https://alpha.example/#main", "")).toMatchObject({ state: "existing", page: { id: home.id } });
  for (const path of ["/menu", "/book", "/events"]) await add(path);
  const last = await Promise.all([addLinkPage(workspace.id, domain, "/story", ""), addLinkPage(workspace.id, domain, "/notes", "")]);
  expect(last.map(result => result.state).sort()).toEqual(["added", "limit"]);
  expect((await linkPageView(workspace.id, domain))?.usage.pages).toBe(5);
  expect((await db().select().from(monitors).where(eq(monitors.workspaceId, workspace.id))).filter(row => row.kind === "links")).toHaveLength(5);

  checker.mockImplementation((url: string) => response(url, [finding("/about", "pass", "link_works")]));
  expect(await checkWatchedLinkPage(workspace.id, domain, home.id)).toBe("checked");
  expect(checker).toHaveBeenCalledWith(home.url, home.skip);
  expect((await linkPageView(workspace.id, domain, home.id))?.results).toHaveLength(1);
  expect(await stopWatchingLinkPage(workspace.id, domain, home.id)).toBe(true);
  expect(await linkPageView(workspace.id, domain, home.id)).toBeNull();
  expect((await linkPageView(workspace.id, domain))?.usage.pages).toBe(4);
});

it("needs ten minutes to confirm each problem, groups two pages, and handles each link decision", async () => {
  const home = await add("/");
  const other = await add("/visit");
  let changed = false;
  checker.mockImplementation((url: string) => response(url, url === home.url ? [
    changed ? finding("/menu.pdf", "problem", "link_missing_file") : finding("/menu.pdf", "pass", "link_works"),
  ] : [
    finding("/book", "pass", "link_works", changed ? "https://new.example/" : "https://table.example/a"),
    finding("/maps", "unknown", "link_timeout"),
    finding("/private", "unknown", "link_refused"),
  ]));
  const checkBoth = async () => {
    expect(await checkWatchedLinkPage(workspace.id, domain, home.id)).toBe("checked");
    expect(await checkWatchedLinkPage(workspace.id, domain, other.id)).toBe("checked");
  };
  await checkBoth();
  changed = true;
  time += day;
  await checkBoth();
  time += 10 * minute - 1;
  await checkBoth();
  expect((await watchSiteDetail(workspace.id, domain))?.problems).toEqual([]);
  time += 1;
  await checkBoth();
  const [open] = (await watchSiteDetail(workspace.id, domain))!.problems;
  expect(open).toMatchObject({
    signal: "links", urgency: "this_week", after: { checked: 4, problems: [
      { pageId: home.id, kind: "link_missing_file", statusCode: 404 },
      { pageId: other.id, kind: "new_destination", before: "https://table.example/a", after: "https://new.example/" },
    ] },
  });
  const current = open!.after;
  if (current.type !== "links") throw new Error("Expected link issue.");
  await checkBoth();
  expect((await watchSiteDetail(workspace.id, domain))?.problems).toHaveLength(1);
  time += minute;
  expect(await decideLink(workspace.id, domain, other.id, current.problems[1]!.linkId, "expected")).toBe("saved");
  expect(await decideLink(workspace.id, domain, home.id, current.problems[0]!.linkId, "ignore")).toBe("saved");
  // The checker receives the site's skip list and excludes those addresses.
  checker.mockImplementation((url: string, skip: string[]) => response(url, url === home.url
    ? [finding("/menu.pdf", "problem", "link_missing_file")].filter(row => !skip.includes(row.url))
    : [finding("/book", "pass", "link_works", "https://new.example/")]));
  await checkBoth();
  expect((await watchSiteDetail(workspace.id, domain))?.problems).toEqual([]);
  expect((await linkPageView(workspace.id, domain, home.id))?.selected?.skip).toContain(`https://${domain}/menu.pdf`);
  expect(await db().select().from(issues).where(eq(issues.workspaceId, workspace.id))).toMatchObject([{ id: open!.id, closedAt: now() }]);
});

it("keeps the last good rows when the page fails and restarts an interrupted confirmation", async () => {
  const page = await add("/");
  checker.mockImplementation((url: string) => response(url, [finding("/menu.pdf", "pass", "link_works")]));
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  const initial = (await linkPageView(workspace.id, domain, page.id))!.selected!.lastCheckedAt;
  expect(initial).toEqual(now());
  time += minute;
  checker.mockImplementation(() => ({ pageUrl: null, status: "unknown", code: "links_page_unavailable", problems: 0, limited: false, links: [] }));
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  const failed = await linkPageView(workspace.id, domain, page.id);
  expect(failed).toMatchObject({ selected: { lastCheckedAt: initial, failedAt: now() }, results: [{ finding: { status: "pass" } }] });
  const monitor = (await db().select().from(monitors).where(eq(monitors.linkPageId, page.id)))[0]!;
  expect(monitor.nextAt.getTime()).toBe(time + 60 * minute);

  checker.mockImplementation((url: string) => response(url, [finding("/menu.pdf", "problem", "link_missing_file")]));
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  time += 10 * minute;
  checker.mockImplementation((url: string) => response(url, [finding("/menu.pdf", "unknown", "link_timeout")]));
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  time += minute;
  checker.mockImplementation((url: string) => response(url, [finding("/menu.pdf", "problem", "link_missing_file")]));
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  expect(await linkSiteStats(workspace.id, page.siteId)).toMatchObject({ problems: 0, pending: true });
  expect((await watchSiteDetail(workspace.id, domain))?.problems).toEqual([]);
});


it("reuses a closed site issue for a second confirmed failure on the same local day", async () => {
  const page = await add("/");
  let broken = "";
  checker.mockImplementation((url: string) => response(url, ["/menu", "/events"].map(path => path === broken
    ? finding(path, "problem", "link_missing_page") : finding(path, "pass", "link_works"))));
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  broken = "/menu";
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  time += 10 * minute;
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  const [original] = (await watchSiteDetail(workspace.id, domain))!.problems;
  broken = "";
  time += minute;
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  expect((await watchSiteDetail(workspace.id, domain))?.problems).toEqual([]);

  broken = "/events";
  time += minute;
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  time += 10 * minute;
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  expect((await watchSiteDetail(workspace.id, domain))?.problems).toMatchObject([
    { id: original!.id, after: { problems: [{ url: "https://alpha.example/events" }] } },
  ]);
  const events = await db().select().from(changes).where(eq(changes.workspaceId, workspace.id));
  expect(events.filter(row => row.kind === "opened")).toHaveLength(1);
  expect(events.filter(row => row.kind === "fixed")).toHaveLength(1);
});

it("keeps page UUIDs and decisions private even when another workspace watches the same domain", async () => {
  const page = await add("/");
  const second = await watchWorkspace();
  try {
    expect(await addSites(second.id, domain)).toMatchObject({ added: 1 });
    expect(await linkPageView(second.id, domain, page.id)).toBeNull();
    expect(await checkWatchedLinkPage(second.id, domain, page.id)).toBe("missing");
    expect(await decideLink(second.id, domain, page.id, page.id, "ignore")).toBe("missing");
    expect(await decideLink(second.id, domain, page.id, page.id, "expected")).toBe("missing");
    expect(await stopWatchingLinkPage(second.id, domain, page.id)).toBe(false);
    expect((await linkPageView(workspace.id, domain, page.id))?.selected?.id).toBe(page.id);
    expect(checker).not.toHaveBeenCalled();
  } finally {
    await second.remove();
  }
});

it("waits for the grouped link issue to recover again before delivering a held recovery", async () => {
  const recipient = await addRecipient(workspace.id, "link-recovery@example.test", now());
  await confirmRecipient(workspace.id, recipient.id, now());
  const page = await add("/");
  let broken = "/menu";
  checker.mockImplementation((url: string) => response(url, ["/menu", "/events"].map(path => path === broken
    ? finding(path, "problem", "link_missing_page") : finding(path, "pass", "link_works"))));
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  time += 10 * minute;
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  expect(await queueWatchAlerts()).toBe(1);
  expect(await retryMessages()).toBe(1);

  await updateAlertSettings(workspace.id, { enabled: ["links"], from: "00:00", until: "06:00" });
  time += minute;
  broken = "";
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  expect(await queueWatchAlerts()).toBe(0);
  broken = "/events";
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  time += 10 * minute;
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  await updateAlertSettings(workspace.id, { enabled: ["links"], from: "", until: "" });
  expect(await queueWatchAlerts()).toBe(0);
  broken = "";
  await checkWatchedLinkPage(workspace.id, domain, page.id);
  expect(await queueWatchAlerts()).toBe(1);
});

it("undoes a moved link from Recent changes for 30 days without changing another workspace", async () => {
  const page = await add("/contact");
  const other = await watchWorkspace();
  try {
    await addSites(other.id, domain);
    checker.mockResolvedValue(response(page.url, [finding("/book", "pass", "link_works", "https://table.example/")]));
    await checkWatchedLinkPage(workspace.id, domain, page.id);
    checker.mockResolvedValue(response(page.url, [finding("/book", "pass", "link_works", "https://new.example/")]));
    time += day;
    await checkWatchedLinkPage(workspace.id, domain, page.id);
    time += 10 * minute;
    await checkWatchedLinkPage(workspace.id, domain, page.id);
    const [issue] = (await watchSiteDetail(workspace.id, domain))!.problems;
    if (issue?.after.type !== "links") throw new Error("The fixture needs a moved link to undo.");
    const linkId = issue.after.problems[0]!.linkId;
    expect(await decideLink(workspace.id, domain, page.id, linkId, "expected")).toBe("saved");
    await checkWatchedLinkPage(workspace.id, domain, page.id);
    const expected = (await watchSiteDetail(workspace.id, domain))!.changes.find(row => row.change.kind === "expected");
    expect(expected?.undoable).toBe(true);
    expect(await undoLinkChange(other.id, domain, expected!.change.id)).toBe("unavailable");
    expect(await undoLinkChange(workspace.id, domain, expected!.change.id)).toBe("saved");
    expect(await undoLinkChange(workspace.id, domain, expected!.change.id)).toBe("unavailable");
    expect((await watchSiteDetail(workspace.id, domain))?.problems[0]).toMatchObject({
      id: issue.id, after: { problems: [{ before: "https://table.example/", after: "https://new.example/" }] },
    });

    time += minute;
    expect(await decideLink(workspace.id, domain, page.id, linkId, "expected")).toBe("saved");
    const latest = (await watchSiteDetail(workspace.id, domain))!.changes.find(row => row.change.kind === "expected");
    expect(latest?.undoable).toBe(true);
    time += 30 * day;
    expect(await undoLinkChange(workspace.id, domain, latest!.change.id)).toBe("unavailable");
    expect((await watchSiteDetail(workspace.id, domain))?.problems).toHaveLength(0);
  } finally {
    await other.remove();
  }
});

it("only offers Undo for the latest accepted destination when a link returns to an earlier destination", async () => {
  const page = await add("/contact");
  const check = () => checkWatchedLinkPage(workspace.id, domain, page.id);
  const set = (host: string) => checker.mockResolvedValue(response(page.url, [finding("/book", "pass", "link_works", `https://${host}.example/`)]));
  set("a");
  await check();
  const decisions = [];
  for (const host of ["b", "c", "b"]) {
    time += minute;
    set(host);
    await check();
    time += 10 * minute;
    await check();
    const [issue] = (await watchSiteDetail(workspace.id, domain))!.problems;
    if (issue?.after.type !== "links") throw new Error("Expected a moved link.");
    expect(await decideLink(workspace.id, domain, page.id, issue.after.problems[0]!.linkId, "expected")).toBe("saved");
    decisions.push((await watchSiteDetail(workspace.id, domain))!.changes.find(row => row.change.kind === "expected")!.change.id);
  }
  const history = (await watchSiteDetail(workspace.id, domain))!.changes;
  expect(history.filter(row => row.undoable).map(row => row.change.id)).toEqual([decisions[2]]);
  expect(await undoLinkChange(workspace.id, domain, decisions[0]!)).toBe("unavailable");
  expect(await undoLinkChange(workspace.id, domain, decisions[2]!)).toBe("saved");
  expect((await watchSiteDetail(workspace.id, domain))?.problems[0]).toMatchObject({
    after: { problems: [{ before: "https://c.example/", after: "https://b.example/" }] },
  });
});
