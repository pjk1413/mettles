import { expect, it } from "vitest";
import { joinInput, joinLaunchList, launchListSize } from "./index";

it("adds an email once, whatever its case", async () => {
  const before = await launchListSize();
  await joinLaunchList(joinInput.parse({ email: "Owner@Agency.example", sites: "6-20" }));
  await joinLaunchList(joinInput.parse({ email: "owner@agency.example" }));
  expect(await launchListSize()).toBe(before + 1);
});
