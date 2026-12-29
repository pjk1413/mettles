import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "./env";

export type Email = { to: string; subject: string; html: string; text: string };
export interface MailProvider {
  send(key: string, email: Email): Promise<void>;
}

export function resendMail(apiKey: string, from: string, endpoint = "https://api.resend.com"): MailProvider {
  return {
    async send(key, email) {
      const response = await fetch(new URL("/emails", endpoint), {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", "idempotency-key": key },
        body: JSON.stringify({ ...email, to: [email.to], from }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error("Mail provider did not accept the message.");
    },
  };
}

export function fakeMail(directory: string): MailProvider {
  return {
    async send(key, email) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const name = createHash("sha256").update(key).digest("hex");
      const path = join(directory, `${name}.json`);
      const temporary = join(directory, `.${randomUUID()}.tmp`);
      await writeFile(temporary, JSON.stringify(email), { flag: "wx", mode: 0o600 });
      try {
        await link(temporary, path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      } finally {
        await unlink(temporary);
      }
    },
  };
}

export function mailProvider(): MailProvider {
  const settings = env();
  if (settings.FAKE_SERVICES === "1") return fakeMail(settings.FAKE_MAIL_DIR);
  if (!settings.RESEND_API_KEY || !settings.MAIL_FROM) throw new Error("Email delivery settings are required.");
  return resendMail(settings.RESEND_API_KEY, settings.MAIL_FROM);
}
