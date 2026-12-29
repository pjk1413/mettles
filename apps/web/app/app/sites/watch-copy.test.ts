import { expect, it } from "vitest";
import type { SiteIssue } from "@mettles/core/watching";
import { fixCopy, issueTitle } from "./watch-copy";

const at = new Date("2030-01-01T00:00:00Z");
const mx = (value: string) => ({
  signal: "mx", urgency: "now",
  before: { type: "records", values: ["10 beta.example"] },
  after: { type: "records", values: [value] },
}) as SiteIssue;

it("distinguishes edited priority, a changed host and a site that accepts no mail", () => {
  expect(issueTitle(mx("20 beta.example"), at)).toBe("The MX records changed");
  expect(issueTitle(mx("10 gamma.example"), at)).toBe("Incoming mail goes to a different server");
  expect(issueTitle(mx("0 ."), at)).toBe("The site no longer accepts incoming mail");
  expect(issueTitle({ ...mx("10 gamma.example"), before: { type: "records", values: ["0 ."] } }, at)).toBe("The site now accepts incoming mail");
  expect(fixCopy(mx("0 ."), "alpha.example", null, "UTC").why).toContain("doesn’t accept mail");
});
