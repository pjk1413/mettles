import { z } from "zod";

export const paidPlanInput = z.enum(["solo", "agency"]);
export type PaidPlan = z.infer<typeof paidPlanInput>;
export type PlanName = "check" | PaidPlan;
export type UsageItem = "sites" | "pages" | "forms" | "jobs" | "recipients";
export type Usage = Record<UsageItem, number>;

export type AccessStatus = "pending" | "active" | "canceling" | "canceled" | "past_due" | "paused";
