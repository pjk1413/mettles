import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { findingText } from "./index";

it("has a title and explanation for every checker finding code", () => {
  const folders = ["mail", "domain-check", "links", "security"].map(path => join("packages/checks/src", path));
  const pattern = /"((?:spf|mx|dmarc|dkim|dns|cert|redirect|site|link|links|security|header|hsts|frame)_[a-z0-9_]+|connection_refused|no_address)"/g;
  const codes = new Set(folders.flatMap(folder => readdirSync(folder).filter(file => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .flatMap(file => [...readFileSync(join(folder, file), "utf8").matchAll(pattern)].map(match => match[1]!))));
  expect(codes.size).toBeGreaterThan(60);
  const missing = [...codes].filter(code => !findingText[code]?.title || !findingText[code]?.why);
  expect(missing).toEqual([]);
});

it("has steps for each actionable problem or advice code", () => {
  const actionable = [
    "spf_missing", "spf_multiple", "spf_invalid", "spf_lookup_limit", "spf_loop", "spf_include_invalid",
    "spf_all_open", "spf_all_neutral", "spf_all_missing",
    "mx_missing", "mx_invalid_null", "mx_invalid_host", "mx_no_address", "mx_alias",
    "dmarc_missing", "dmarc_multiple", "dmarc_invalid_policy", "dmarc_watch_only", "dmarc_no_reports",
    "dkim_missing", "dkim_empty_key", "dkim_invalid_key", "dkim_multiple", "dkim_rsa_too_short", "dkim_rsa_1024",
    "dns_disagree", "cert_due", "cert_soon", "cert_expired", "cert_wrong_name", "cert_untrusted",
    "redirect_insecure", "redirect_loop", "redirect_limit", "site_http_error", "connection_refused", "no_address",
    "link_missing_page", "link_missing_file", "header_missing", "hsts_weak", "frame_unrestricted",
  ];
  expect(actionable.filter(code => !findingText[code]?.steps?.length)).toEqual([]);
});
