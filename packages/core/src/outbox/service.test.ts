import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { db, resetClock, setClock } from "../providers";
import * as provider from "../providers/mail";
import { messages } from "./schema";
import { deliverEmail, queueEmail, retryMessages } from "./index";

const minute = 60_000;
const start = Date.parse("2030-04-03T10:00:00Z");
const sample = { to: "outbox@example.test", subject: "Test", text: "test-only link", html: "<p>test-only link</p>" };

afterEach(() => { resetClock(); vi.restoreAllMocks(); });

it("leases one message across workers, retries with increasing waits, and never resends the same key", async () => {
  const key = "retry/one";
  const send = vi.fn<provider.MailProvider["send"]>().mockRejectedValueOnce(new Error()).mockRejectedValueOnce(new Error()).mockResolvedValue(undefined);
  vi.spyOn(provider, "mailProvider").mockReturnValue({ send });
  const at = (offset: number) => setClock(() => new Date(start + offset));
  at(0);
  await queueEmail(key, "confirm-email", sample);
  const [queued] = await db().select().from(messages).where(eq(messages.key, key));
  expect(queued?.payload).toBeTruthy();
  expect(queued?.payload).not.toContain(sample.text);
  expect((await Promise.all([deliverEmail(key), deliverEmail(key)])).sort()).toEqual([false, true]);
  expect(send).toHaveBeenCalledTimes(1);
  at(minute - 1);
  expect(await retryMessages()).toBe(0);
  at(minute);
  expect(await retryMessages()).toBe(1);
  at(3 * minute - 1);
  expect(await retryMessages()).toBe(0);
  at(3 * minute);
  expect(await retryMessages()).toBe(1);
  await queueEmail(key, "confirm-email", sample);
  expect(await deliverEmail(key)).toBe(false);
  expect(send.mock.calls).toEqual([[key, sample], [key, sample], [key, sample]]);
  const [done] = await db().select().from(messages).where(eq(messages.key, key));
  expect(done).toMatchObject({ payload: null, tries: 3, sentAt: new Date(start + 3 * minute) });
});

it("retires a failed message after a day and clears its encrypted payload", async () => {
  const key = "retry/abandoned";
  const send = vi.fn<provider.MailProvider["send"]>().mockRejectedValue(new Error());
  vi.spyOn(provider, "mailProvider").mockReturnValue({ send });
  setClock(() => new Date(start));
  await queueEmail(key, "reset-password", sample);
  await deliverEmail(key);
  setClock(() => new Date(start + 24 * 60 * minute));
  expect(await retryMessages()).toBe(0);
  expect(send).toHaveBeenCalledTimes(1);
  const [old] = await db().select().from(messages).where(eq(messages.key, key));
  expect(old).toMatchObject({ sentAt: null, payload: null, tries: 1 });
});
