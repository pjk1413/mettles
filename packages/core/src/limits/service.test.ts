import { beforeEach, expect, it } from "vitest";
import { db } from "../providers";
import { rateLimits } from "./schema";
import { reserveCheck, visitorAddress } from "./index";

const step = 15 * 60_000;
const start = new Date("2030-04-01T00:00:00Z").getTime();

beforeEach(async () => { await db().delete(rateLimits); });

it("admits exactly ten concurrent checks in a quarter hour and gives the remaining wait", async () => {
  const visitor = "192.0.2.1";
  const at = new Date(start + 30_000);
  const attempts = await Promise.allSettled(Array.from({ length: 12 }, () => reserveCheck("alpha.example", visitor, at)));
  expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(10);
  for (const attempt of attempts) {
    if (attempt.status === "rejected") expect(attempt.reason).toMatchObject({ retrySeconds: 870 });
  }
  expect(JSON.stringify(await db().select().from(rateLimits))).not.toContain(visitor);
  await expect(reserveCheck("alpha.example", visitor, new Date(start + step))).resolves.toBeUndefined();
});

it("admits 60 visitor checks per UTC day regardless of the domain", async () => {
  const visitor = "192.0.2.2";
  for (let block = 0; block < 6; block++) {
    for (let check = 0; check < 10; check++) await reserveCheck(`host${check}.example`, visitor, new Date(start + block * step));
  }
  await expect(reserveCheck("next.example", visitor, new Date(start + 6 * step))).rejects.toMatchObject({ retrySeconds: 81_000 });
  await expect(reserveCheck("next.example", visitor, new Date(start + 86_400_000))).resolves.toBeUndefined();
});

it("admits 30 domain checks per hour across visitors", async () => {
  const domain = "shared.example";
  const at = new Date(start + 45 * 60_000);
  for (let visitor = 1; visitor <= 30; visitor++) await reserveCheck(domain, `192.0.2.${visitor}`, at);
  await expect(reserveCheck(domain, "192.0.2.100", at)).rejects.toMatchObject({ retrySeconds: 900 });
  await expect(reserveCheck(domain, "192.0.2.100", new Date(start + 60 * 60_000))).resolves.toBeUndefined();
});

it("takes the last forwarded IP and uses the local fallback for a malformed value", () => {
  expect(visitorAddress("forged, 192.0.2.1")).toBe("192.0.2.1");
  expect(visitorAddress("192.0.2.1, not-an-ip")).toBe("local");
  expect(visitorAddress(null)).toBe("local");
});
