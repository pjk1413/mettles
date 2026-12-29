import { fakeAuth } from "./auth-fake";
import { supabaseAuth } from "./auth-supabase";
import type { AuthProvider } from "./auth-types";
import { env } from "./env";

export function authProvider(): AuthProvider {
  const settings = env();
  if (settings.FAKE_SERVICES === "1") return fakeAuth;
  if (!settings.SUPABASE_URL || !settings.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Supabase Auth settings are required.");
  return supabaseAuth(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY);
}
