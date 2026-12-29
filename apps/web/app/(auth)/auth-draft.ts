import { emailAddress } from "@mettles/core/accounts";
import { env, unseal, seal } from "@mettles/core/providers";
import { cookies } from "next/headers";

export async function saveAddress(flow: "signup" | "forgot", email: string): Promise<void> {
  (await cookies()).set(`mettles_${flow}_address`, seal(`auth-draft:${flow}`, email), {
    httpOnly: true,
    secure: env().NODE_ENV === "production" || new URL(env().WEB_URL).protocol === "https:",
    sameSite: "lax",
    path: `/${flow}`,
    maxAge: 3600,
  });
}

export async function addressFor(flow: "signup" | "forgot"): Promise<string | undefined> {
  const value = (await cookies()).get(`mettles_${flow}_address`)?.value;
  if (!value) return undefined;
  try {
    return emailAddress.safeParse(unseal(`auth-draft:${flow}`, value)).data;
  } catch {
    return undefined;
  }
}
