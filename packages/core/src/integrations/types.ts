import { z } from "zod";

export const oauthValue = z.string().min(1).max(512);
export const oauthState = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);
export const webhookAddress = z.string().trim().max(2048).pipe(z.url({ protocol: /^https$/u }))
  .refine(value => {
    const url = new URL(value);
    return !url.username && !url.password && !url.port && !url.hash && url.hostname.includes(".");
  }, "Enter an HTTPS address with no credentials, port or fragment.");

export const alertEvent = z.object({
  id: z.uuid(),
  event: z.enum(["issue.opened", "issue.fixed"]),
  domain: z.string().nullable(),
  tool: z.string(),
  title: z.string(),
  before: z.array(z.string()),
  after: z.array(z.string()),
});

export const alertContext = z.object({
  category: z.string(),
  siteId: z.uuid().nullable().optional(),
  issueId: z.uuid().optional(),
  jobId: z.uuid().optional(),
  formId: z.uuid().optional(),
  due: z.number().optional(),
});

export type AlertEvent = z.infer<typeof alertEvent>;
export type AlertContext = z.infer<typeof alertContext>;
export type IntegrationKind = "slack" | "webhook";
