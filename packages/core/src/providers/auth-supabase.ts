import { randomBytes } from "node:crypto";
import { AuthClient, type AuthError, type User } from "@supabase/auth-js";
import type { AuthIdentity, AuthProvider } from "./auth-types";

function identity(user: User | null): AuthIdentity | null {
  return user?.email ? { id: user.id, email: user.email.toLowerCase() } : null;
}

function accept(error: AuthError | null, operation: string): void {
  if (error && ![
    "email_exists", "user_already_exists", "user_not_found", "invalid_credentials",
    "email_not_confirmed", "otp_expired", "over_email_send_rate_limit", "over_request_rate_limit",
  ].includes(error.code ?? "")) throw new Error(`Auth provider could not ${operation}.`);
}

export function supabaseAuth(url: string, serviceRoleKey: string): AuthProvider {
  const client = () => new AuthClient({
    url: new URL("/auth/v1", url).href,
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5000), cache: "no-store" }),
  });

  return {
    async generateLink(input) {
      const args = input.kind === "reset"
        ? { type: "recovery" as const, email: input.email }
        : { type: "signup" as const, email: input.email, password: input.kind === "signup" ? input.password : randomBytes(24).toString("base64url") };
      const admin = client().admin;
      const first = await admin.generateLink(args);
      accept(first.error, "generate a link");
      const user = identity(first.data.user);
      if (!user || user.email !== input.email || !first.data.properties?.hashed_token) return null;
      if (input.kind !== "signup") return { identity: user, token: first.data.properties.hashed_token };

      // A repeated unconfirmed signup must use the latest submitted password.
      // Updating it invalidates the first token, so only email the replacement.
      const changed = await admin.updateUserById(user.id, { password: input.password });
      if (changed.error) throw new Error("Auth provider could not set the signup password.");
      const latest = await admin.generateLink(args);
      accept(latest.error, "generate a replacement link");
      const token = latest.data.properties?.hashed_token;
      return latest.data.user?.id === user.id && token ? { identity: user, token } : null;
    },
    async verifyOtp(token, kind) {
      const { data, error } = await client().verifyOtp({ token_hash: token, type: kind === "reset" ? "recovery" : "email" });
      accept(error, "verify a link");
      return identity(data.user);
    },
    async signIn(email, password) {
      const { data, error } = await client().signInWithPassword({ email, password });
      accept(error, "sign in");
      return data.user?.email_confirmed_at ? identity(data.user) : null;
    },
    async changePassword(id, password) {
      const { error } = await client().admin.updateUserById(id, { password });
      if (error) throw new Error("Auth provider could not change the password.");
    },
    async changeEmail(id, email) {
      const { data, error } = await client().admin.updateUserById(id, { email, email_confirm: true });
      if (error?.code === "email_exists" || error?.code === "user_already_exists") return false;
      if (error) throw new Error("Auth provider could not change the email.");
      return data.user?.id === id && identity(data.user)?.email === email;
    },
    async deleteUser(id) {
      const { error } = await client().admin.deleteUser(id, false);
      if (error && error.code !== "user_not_found") {
        throw new Error("Auth provider could not delete the account.");
      }
    },
  };
}
