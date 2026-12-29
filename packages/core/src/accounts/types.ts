import { z } from "zod";

export const emailAddress = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const passwordInput = z.string()
  .refine(value => Array.from(value).length >= 12, "Use at least 12 characters.")
  .refine(value => Buffer.byteLength(value) <= 72, "Use up to 72 bytes. Some characters use more than one byte.");
export const privateKey = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);
export const linkPurpose = z.enum(["confirm", "reset"]);
export type AuthLinkPurpose = z.infer<typeof linkPurpose>;
export type LinkPurpose = AuthLinkPurpose | "email-change";

export const signupInput = z.object({ email: emailAddress, password: passwordInput });
export const signInInput = z.object({ email: emailAddress, password: z.string().min(1).max(1024) });
export const resetInput = z.object({ key: privateKey, password: passwordInput, again: z.string().max(1024) })
  .refine(input => input.password === input.again, { path: ["again"] });
