import { expect, it } from "vitest";
import { countsForDue, nextJobDue } from "./service-schedule";
import type { JobSchedule } from "./types";

const central = "America/Chicago";
const daily = { frequency: "daily", time: "02:00", weekday: 0, monthDay: 31 } satisfies JobSchedule;

const due = (schedule: JobSchedule, start: string, zone = central) => nextJobDue(schedule, zone, new Date(start)).toISOString();

it("schedules daily jobs once through the missing and repeated local hours", () => {
  expect(due({ ...daily, time: "02:30" }, "2026-03-08T07:00Z")).toBe("2026-03-08T08:30:00.000Z");
  expect(due({ ...daily, time: "02:30" }, "2026-03-08T08:30Z")).toBe("2026-03-09T07:30:00.000Z");
  expect(due({ ...daily, time: "01:30" }, "2026-11-01T05:00Z")).toBe("2026-11-01T06:30:00.000Z");
  expect(due({ ...daily, time: "01:30" }, "2026-11-01T06:30Z")).toBe("2026-11-02T07:30:00.000Z");
});

it("runs every actual hour across both clock changes", () => {
  const schedule = { ...daily, frequency: "hourly", time: "00:10" } as const;
  expect(due(schedule, "2026-03-08T07:10Z")).toBe("2026-03-08T08:10:00.000Z");
  expect(due(schedule, "2026-11-01T06:10Z")).toBe("2026-11-01T07:10:00.000Z");
  expect(due(schedule, "2026-11-01T07:10Z")).toBe("2026-11-01T08:10:00.000Z");
});

it("uses the weekday, clamps the 31st for shorter months, and uses a new zone", () => {
  expect(due({ ...daily, frequency: "weekly", weekday: 1 }, "2026-12-28T08:00Z")).toBe("2027-01-04T08:00:00.000Z");
  expect(due({ ...daily, frequency: "monthly" }, "2027-01-31T08:00Z")).toBe("2027-02-28T08:00:00.000Z");
  expect(due({ ...daily, frequency: "monthly" }, "2028-01-31T08:00Z")).toBe("2028-02-29T08:00:00.000Z");
  expect(due(daily, "2026-12-28T00:00Z")).toBe("2026-12-28T08:00:00.000Z");
  expect(due(daily, "2026-12-28T00:00Z", "America/New_York")).toBe("2026-12-28T07:00:00.000Z");
});

it("allows a check-in exactly half an interval early", () => {
  const schedule = { ...daily, frequency: "hourly", time: "00:00" } as const;
  const expected = new Date("2026-09-01T12:00:00.000Z");
  expect(countsForDue(schedule, central, new Date("2026-09-01T11:30:00.000Z"), expected)).toBe(true);
  expect(countsForDue(schedule, central, new Date("2026-09-01T11:29:59.999Z"), expected)).toBe(false);
});

it("measures the early window from the preceding run across month end and the spring clock change", () => {
  const month = { ...daily, frequency: "monthly" } as const;
  const end = new Date("2027-02-28T02:00:00Z");
  expect(countsForDue(month, "UTC", new Date("2027-02-14T02:00:00Z"), end)).toBe(true);
  expect(countsForDue(month, "UTC", new Date("2027-02-13T02:00:00Z"), end)).toBe(false);
  const skipped = { ...daily, time: "02:30" };
  const spring = new Date("2026-03-08T08:30:00Z");
  expect(countsForDue(skipped, central, new Date("2026-03-07T20:30:00Z"), spring)).toBe(true);
  expect(countsForDue(skipped, central, new Date("2026-03-07T20:29:59Z"), spring)).toBe(false);
});
