export const integrationKinds = ["slack", "webhook"] as const;
export type IntegrationMessageKind = typeof integrationKinds[number];
export type MessageKind = "confirm-email" | "reset-password" | "email-change" | "email-changed" | "support" | "payment-failed" | "alert-invite" | "alert" | "alert-test" | "proof" | IntegrationMessageKind;
