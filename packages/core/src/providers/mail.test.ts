import { once } from "node:events";
import { createServer } from "node:http";
import { expect, it } from "vitest";
import { resendMail } from "./mail";

it("sends both mail representations and preserves the Resend idempotency key on retry", async () => {
  const requests: unknown[] = [];
  const server = createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    requests.push({
      method: request.method, path: request.url, auth: request.headers.authorization,
      key: request.headers["idempotency-key"], body: JSON.parse(raw),
    });
    response.writeHead(requests.length === 1 ? 503 : 200, { "content-type": "application/json" });
    response.end(JSON.stringify({ id: "local-delivery" }));
  });
  server.listen(4416, "127.0.0.1");
  await once(server, "listening");
  try {
    const email = { to: "recipient@example.test", subject: "Test", html: "<p>Private link</p>", text: "Private link" };
    const from = "Mettles <sent@example.test>";
    const mail = resendMail("stub-resend", from, "http://127.0.0.1:4416");
    await expect(mail.send("stable-key", email)).rejects.toThrow("Mail provider did not accept");
    await mail.send("stable-key", email);
    const expected = { method: "POST", path: "/emails", auth: "Bearer stub-resend", key: "stable-key", body: { ...email, to: [email.to], from } };
    expect(requests).toEqual([expected, expected]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
