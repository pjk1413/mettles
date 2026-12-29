import { sessionSeconds, sessionUser } from "@mettles/core/accounts";
import { env } from "@mettles/core/providers";
import { cookies, headers } from "next/headers";

export const sessionCookie = "mettles_session";

function cookieOptions(maxAge: number) {
  const settings = env();
  return {
    httpOnly: true,
    secure: settings.NODE_ENV === "production" || new URL(settings.WEB_URL).protocol === "https:",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export async function writeSession(token: string): Promise<void> {
  (await cookies()).set(sessionCookie, token, cookieOptions(sessionSeconds));
}

export async function clearSession(): Promise<void> {
  (await cookies()).set(sessionCookie, "", cookieOptions(0));
}

export async function readSession(): Promise<string | undefined> {
  return (await cookies()).get(sessionCookie)?.value;
}

export async function viewer() {
  return sessionUser(await readSession());
}

export async function accountRequest() {
  const request = await headers();
  return request.get("origin") === new URL(env().WEB_URL).origin ? request : null;
}

export function afterSignIn(raw: unknown): string {
  if (raw === "/plan" || raw === "/plan/done") return raw;
  return typeof raw === "string" && /^\/app(?:\/[A-Za-z0-9._~-]+)*$/u.test(raw)
    && !raw.split("/").some(part => part === ".." || part === ".") ? raw : "/app";
}
