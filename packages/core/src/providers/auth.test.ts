import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { supabaseAuth } from "./auth-supabase";

const user = {
  id: "049b923e-09d8-49c9-8db8-e3928d35dc08", email: "owner@example.test",
  email_confirmed_at: "2030-04-01T00:00:00.000Z", aud: "authenticated", app_metadata: {}, user_metadata: {},
};
const key = "fake stub service role";
const password = "example password for stub";
const newPassword = "changed password in stub";

it("uses Supabase admin links without sending provider email, verifies tokens and changes the password", async () => {
  const requests: { method?: string; url?: string; auth?: string; apikey?: string; body: Record<string, unknown> }[] = [];
  let configuredPassword = password;
  let confirmationsIssued = 0;
  const server = createServer(async (req, response) => {
    let raw = "";
    for await (const part of req) raw += part;
    const body = JSON.parse(raw || "{}") as Record<string, unknown>;
    requests.push({ method: req.method, url: req.url, auth: req.headers.authorization, apikey: String(req.headers.apikey), body });
    response.setHeader("content-type", "application/json");
    if (req.url === "/auth/v1/admin/generate_link") {
      const hashed_token = body.type === "recovery" ? "hashed-recovery" : `hashed-signup-${++confirmationsIssued}`;
      response.end(JSON.stringify({ ...user, hashed_token, verification_type: body.type }));
    } else if (req.url === "/auth/v1/verify" && body.token_hash !== "expired") {
      response.end(JSON.stringify({ user, access_token: "stub-access", refresh_token: "stub-refresh", expires_in: 3600 }));
    } else if (req.url === `/auth/v1/admin/users/${user.id}`) {
      configuredPassword = body.password as string;
      response.end(JSON.stringify({ user }));
    } else if (req.url === "/auth/v1/token?grant_type=password" && body.email === user.email && body.password === configuredPassword) {
      response.end(JSON.stringify({ user, access_token: "stub-access", refresh_token: "stub-refresh", expires_in: 3600 }));
    } else {
      response.writeHead(400, { "x-supabase-api-version": "2024-01-01" });
      response.end(JSON.stringify({ code: body.token_hash === "expired" ? "otp_expired" : "invalid_credentials" }));
    }
  });
  server.listen(4415, "127.0.0.1");
  await once(server, "listening");
  try {
    const auth = supabaseAuth(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, key);
    const signup = await auth.generateLink({ kind: "signup", email: user.email, password });
    expect(signup).toEqual({ identity: { id: user.id, email: user.email }, token: "hashed-signup-2" });
    expect(await auth.verifyOtp(signup!.token, "confirm")).toEqual(signup!.identity);
    const reset = await auth.generateLink({ kind: "reset", email: user.email });
    expect(reset?.token).toBe("hashed-recovery");
    expect(await auth.verifyOtp(reset!.token, "reset")).toEqual(signup!.identity);
    expect(await auth.verifyOtp("expired", "reset")).toBeNull();
    await auth.changePassword(user.id, newPassword);
    expect(await auth.signIn(user.email, password)).toBeNull();
    expect(await auth.signIn(user.email, newPassword)).toEqual(signup!.identity);
    expect(requests.map(item => item.method + " " + item.url)).toEqual([
      "POST /auth/v1/admin/generate_link",
      `PUT /auth/v1/admin/users/${user.id}`,
      "POST /auth/v1/admin/generate_link",
      "POST /auth/v1/verify",
      "POST /auth/v1/admin/generate_link",
      "POST /auth/v1/verify",
      "POST /auth/v1/verify",
      `PUT /auth/v1/admin/users/${user.id}`,
      "POST /auth/v1/token?grant_type=password",
      "POST /auth/v1/token?grant_type=password",
    ]);
    expect(requests[0]?.body).toMatchObject({ email: user.email, type: "signup", password });
    expect(requests[3]?.body).toMatchObject({ token_hash: "hashed-signup-2", type: "email" });
    expect(requests[4]?.body).toMatchObject({ email: user.email, type: "recovery" });
    expect(requests[5]?.body).toMatchObject({ token_hash: "hashed-recovery", type: "recovery" });
    expect(requests.every(request => request.auth === `Bearer ${key}` && request.apikey === key)).toBe(true);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
