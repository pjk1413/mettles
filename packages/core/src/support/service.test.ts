import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { db, setClock } from "../providers";
import { supportMessages } from "./schema";
import { sendSupportMessage } from "./service";
import { messageLength, supportInput } from "./types";

it("stores the validated message and the time it was sent", async () => {
  const email = "support-test@agency.example";
  const sentAt = new Date("2026-12-27T12:00:00Z");
  setClock(() => sentAt);
  await sendSupportMessage(supportInput.parse({ email, message: " Please help with the mail check. " }));
  const rows = await db().select().from(supportMessages).where(eq(supportMessages.email, email));
  expect(rows).toMatchObject([{ email, message: "Please help with the mail check.", sentAt }]);
});

it("accepts 5,000 characters and refuses longer or empty messages and bad email", () => {
  const email = "support-test@agency.example";
  const message = "x".repeat(messageLength);
  expect(supportInput.safeParse({ email, message }).success).toBe(true);
  expect(supportInput.safeParse({ email, message: message + "x" }).success).toBe(false);
  expect(supportInput.safeParse({ email, message: "   " }).success).toBe(false);
  expect(supportInput.safeParse({ email: "nope", message }).success).toBe(false);
});
