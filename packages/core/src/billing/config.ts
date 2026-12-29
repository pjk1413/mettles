import type { PlanName, Usage } from "./types";

type Plan = {
  name: string;
  monthlyDollars: number;
  limits: Usage;
  historyDays: number;
  integrations: boolean;
  clientReports: boolean;
};

export const plans = {
  check: {
    name: "Check", monthlyDollars: 0, limits: { sites: 0, pages: 0, forms: 0, jobs: 0, recipients: 0 },
    historyDays: 0, integrations: false, clientReports: false,
  },
  solo: {
    name: "Solo", monthlyDollars: 12, limits: { sites: 5, pages: 5, forms: 2, jobs: 5, recipients: 2 },
    historyDays: 90, integrations: true, clientReports: false,
  },
  agency: {
    name: "Agency", monthlyDollars: 49, limits: { sites: 50, pages: 100, forms: 20, jobs: 50, recipients: 10 },
    historyDays: 365, integrations: true, clientReports: true,
  },
} as const satisfies Record<PlanName, Plan>;

export const usageLabels = {
  sites: "Sites", pages: "Pages checked for links", forms: "Forms", jobs: "Jobs", recipients: "Email recipients",
} as const;
