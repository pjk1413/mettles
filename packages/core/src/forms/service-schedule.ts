import { nextJobDue } from "../jobs";
import type { SavedForm } from "./repo";

export const minute = 60_000;
export const waitForLead = 10 * minute;
export const secondTryAfter = 15 * minute;

export function nextFormRun(form: Pick<SavedForm, "schedule">, timeZone: string, at: Date) {
  return nextJobDue({ frequency: "daily", time: form.schedule, monthDay: 1, weekday: 0 }, timeZone, at);
}
