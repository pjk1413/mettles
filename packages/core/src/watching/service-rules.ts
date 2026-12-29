import { isDeepStrictEqual } from "node:util";
import { day } from "./config";
import { securityLosses } from "./service-security";
import type { Milestone, Reading, Signal, Urgency } from "./types";

const addressSignals: Signal[] = ["a", "aaaa", "cname"];

export function equivalent(left: Reading | null, right: Reading | null): boolean {
  if (left?.type === "availability" && right?.type === "availability") return left.available === right.available;
  if (left?.type === "redirect" && right?.type === "redirect") {
    return left.host === right.host && left.path === right.path && left.hops === right.hops;
  }
  if (left?.type === "records" && right?.type === "records") {
    return Boolean(left.problem) === Boolean(right.problem) && isDeepStrictEqual(left.values, right.values);
  }
  return isDeepStrictEqual(left, right);
}

type Decision = { keep: Reading } | { urgency: Urgency; immediate?: boolean; milestone?: Milestone };

function certificateDecision(
  value: Extract<Reading, { type: "certificate" }>, baseline: Reading | null, at: Date,
): Decision {
  if (value.problem) {
    return equivalent(baseline, value) ? { keep: value } : { urgency: "now", immediate: value.problem === "cert_expired" };
  }
  const expires = Date.parse(value.validTo);
  const issued = Date.parse(value.validFrom);
  const daysLeft = Math.ceil((expires - at.getTime()) / day);
  const longLived = expires - issued > 100 * day;
  const milestones: Milestone[] = longLived ? [1, 7, 14, 30] : [1, 7, 14];
  const milestone = milestones.find(threshold => daysLeft <= threshold);
  return milestone ? { urgency: milestone === 1 ? "now" : "this_week", immediate: true, milestone } : { keep: value };
}

export function decide(signal: Signal, value: Reading, baseline: Reading | null, at: Date): Decision {
  if (value.type === "certificate") return certificateDecision(value, baseline, at);
  if (value.type === "security") return securityLosses(baseline, value).length ? { urgency: "this_week" } : { keep: value };
  if (value.type === "availability") {
    return value.available || equivalent(baseline, value) ? { keep: value } : { urgency: "now" };
  }
  if (!baseline || equivalent(baseline, value)) return { keep: baseline ?? value };
  if (addressSignals.includes(signal) && value.type === "records" && baseline.type === "records" && value.values.length) {
    if (value.values.some(address => baseline.values.includes(address))) {
      return { keep: { type: "records", values: [...new Set([...baseline.values, ...value.values])].sort() } };
    }
  }
  const newHost = value.type === "redirect" && baseline.type === "redirect" && value.host !== baseline.host;
  return { urgency: signal === "mx" || signal === "ns" || newHost ? "now" : "this_week" };
}
