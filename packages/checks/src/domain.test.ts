import { describe, expect, it } from "vitest";
import { parseDomain } from "./domain";

describe("parseDomain", () => {
  it.each([
    ["northpine.example", "northpine.example"],
    [" https://Www.Northpine.example/about?x=1 ", "www.northpine.example"],
    ["northpine.example.", "northpine.example"],
    ["bücher.example", "xn--bcher-kva.example"],
  ])("accepts %s", (input, domain) => expect(parseDomain(input)).toEqual({ ok: true, domain }));

  it.each([
    ["", "empty"],
    ["northpine", "no_ending"],
    ["cedar clinic", "not_a_domain"],
    ["127.0.0.1", "not_a_domain"],
    ["http://[::1]/", "not_a_domain"],
    ["user@northpine.example", "not_a_domain"],
    ["-bad.example", "not_a_domain"],
  ])("refuses %s", (input, reason) => expect(parseDomain(input)).toEqual({ ok: false, reason }));
});
