export type AuthIdentity = { id: string; email: string };
export type AuthLinkInput =
  | { kind: "signup"; email: string; password: string }
  | { kind: "resend" | "reset"; email: string };

export type AuthLink = {
  identity: AuthIdentity;
  token: string;
};

export interface AuthProvider {
  generateLink(input: AuthLinkInput): Promise<AuthLink | null>;
  verifyOtp(token: string, kind: "confirm" | "reset"): Promise<AuthIdentity | null>;
  signIn(email: string, password: string): Promise<AuthIdentity | null>;
  changePassword(id: string, password: string): Promise<void>;
  changeEmail(id: string, email: string): Promise<boolean>;
  deleteUser(id: string): Promise<void>;
}
