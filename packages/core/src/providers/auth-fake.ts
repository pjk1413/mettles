import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import type { AuthLinkInput, AuthProvider } from "./auth-types";
import { db } from "./db";
import { fakeAuthUsers } from "./schema";

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, 32, (error, result) => error ? reject(error) : resolve(result)));
}

async function credentials(password: string) {
  const salt = randomBytes(16);
  return { salt: salt.toString("base64url"), passwordDigest: (await derive(password, salt)).toString("base64url") };
}

function digest(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

async function accountFor(email: string) {
  const [row] = await db().select().from(fakeAuthUsers).where(eq(fakeAuthUsers.email, email));
  return row;
}

export function exportFakeIdentity(id: string) {
  return db().select({ email: fakeAuthUsers.email, confirmed: fakeAuthUsers.confirmed }).from(fakeAuthUsers).where(eq(fakeAuthUsers.id, id));
}

export const fakeAuth: AuthProvider = {
  async generateLink(input: AuthLinkInput) {
    const current = await accountFor(input.email);
    if (current?.confirmed && input.kind !== "reset") return null;
    if (input.kind === "reset" ? !current?.confirmed : input.kind === "resend" && !current) return null;
    const created = input.kind === "signup" ? await credentials(input.password) : undefined;
    const token = randomBytes(32).toString("base64url");
    const key = digest(token);
    const state = input.kind === "reset" ? { resetKey: key } : { confirmKey: key };
    const [user] = current
      ? await db().update(fakeAuthUsers).set({ ...created, ...state }).where(eq(fakeAuthUsers.id, current.id)).returning()
      : await db().insert(fakeAuthUsers).values({ email: input.email, ...created!, ...state }).returning();
    return user ? { identity: { id: user.id, email: user.email }, token } : null;
  },

  async verifyOtp(token, kind) {
    const key = digest(token);
    const rows = await db().update(fakeAuthUsers)
      .set(kind === "confirm" ? { confirmed: true, confirmKey: null } : { resetKey: null })
      .where(eq(kind === "confirm" ? fakeAuthUsers.confirmKey : fakeAuthUsers.resetKey, key))
      .returning({ id: fakeAuthUsers.id, email: fakeAuthUsers.email });
    return rows[0] ?? null;
  },

  async signIn(email, password) {
    const account = await accountFor(email);
    const salt = account ? Buffer.from(account.salt, "base64url") : Buffer.alloc(16);
    const hash = await derive(password, salt);
    return account?.confirmed && timingSafeEqual(Buffer.from(account.passwordDigest, "base64url"), hash)
      ? { id: account.id, email } : null;
  },

  async changePassword(id, password) {
    const changed = await db().update(fakeAuthUsers)
      .set({ ...await credentials(password), confirmKey: null, resetKey: null })
      .where(eq(fakeAuthUsers.id, id)).returning({ id: fakeAuthUsers.id });
    if (!changed.length) throw new Error("Fake account is missing.");
  },
  async changeEmail(id, email) {
    const current = await accountFor(email);
    if (current && current.id !== id) return false;
    const rows = await db().update(fakeAuthUsers).set({ email, confirmed: true, confirmKey: null, resetKey: null })
      .where(eq(fakeAuthUsers.id, id)).returning({ id: fakeAuthUsers.id });
    return rows.length === 1;
  },
  async deleteUser(id) {
    await db().delete(fakeAuthUsers).where(eq(fakeAuthUsers.id, id));
  },
};
