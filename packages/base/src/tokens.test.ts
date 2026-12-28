import { expect, it } from "vitest";
import { sameSecret } from "./tokens";

it("matches only the same non-empty secret", () => {
  expect(sameSecret("abc", "abc")).toBe(true);
  expect(sameSecret("abd", "abc")).toBe(false);
  expect(sameSecret("abcd", "abc")).toBe(false);
  expect(sameSecret(undefined, "abc")).toBe(false);
  expect(sameSecret("", "")).toBe(false);
});
