import { randomUUID } from "node:crypto";
import type { fixtureInternet } from "./internet";

export const formDomain = "alpha.example";
const html = { "content-type": "text/html" };
const fields = '<label for="f-name">Name</label><input id="f-name" name="name"><label for="f-email">Email</label><input id="f-email" type="email" name="email"><label for="f-tel">Phone</label><input id="f-tel" type="tel" name="phone"><label for="f-message">Message</label><textarea id="f-message" name="message"></textarea>';
const form = (action: string, attributes = "", extra = "") =>
  `<form action="${action}" ${attributes}>${fields}${extra}<button type="submit">Send</button></form>`;

type Fixture = Awaited<ReturnType<typeof fixtureInternet>>;
type Seen = Fixture["webCalls"][number];
export type FormLead = { path: string; values: Record<string, string>; cookie?: string; valid: boolean };

async function values(call: Seen) {
  if (call.post?.contentType?.startsWith("multipart/form-data;")) {
    const decoded = await new Response(call.post.body, { headers: { "content-type": call.post.contentType } }).formData();
    return Object.fromEntries([...decoded].map(([name, value]) => [name, String(value)]));
  }
  return Object.fromEntries(new URLSearchParams(call.post?.body ?? (call.path.split("?")[1] ?? "")));
}

export function formSiteFixture(fixture: Fixture, deliver?: (lead: FormLead) => Promise<void>) {
  const leads: FormLead[] = [];
  const sessions = new Set<string>();
  let receive = true;
  let rejected = false;
  function basic(down = false) {
    fixture.web(formDomain, "/forms/basic", down ? { status: 503 } : {
      headers: html, body: form("/forms/submit", 'method="post" aria-label="Contact form"'),
    });
  }
  basic();
  fixture.web(formDomain, "/forms/multipart", {
    headers: html, body: form("/forms/submit/multipart", 'method="post" enctype="multipart/form-data"'),
  });
  fixture.web(formDomain, "/forms/options", {
    headers: html, body: form("/forms/submit/options", 'method="post"',
      '<label for="topic">Topic</label><select id="topic" name="topic"><option value="">Choose</option><option disabled value="unused">Unavailable</option><option value="support">Support</option></select><label><input type="checkbox" name="agreed" value="1" required>Agree</label>'),
  });
  fixture.web(formDomain, "/forms/token", () => {
    const session = randomUUID();
    sessions.add(session);
    return {
      headers: { ...html, "set-cookie": `fixture-session=${session}; Path=/forms; HttpOnly` },
      body: form("/forms/submit/token", 'method="post"', `<input name="csrf" type="hidden" value="${session}">`),
    };
  });
  fixture.web(formDomain, "/forms/get", { headers: html, body: form("/forms/submit/get", 'method="get"') });
  fixture.web(formDomain, "/forms/two", { headers: html, body:
    form("/forms/submit/one", 'method="post" name="Sales"') + form("/forms/submit/two", 'method="post" name="Support"'),
  });
  fixture.web(formDomain, "/forms/captcha", { headers: html, body: form("/forms/submit", 'method="post"', '<div class="g-recaptcha"></div>') });
  fixture.web(formDomain, "/forms/upload", { headers: html, body: form("/forms/submit", 'method="post"', '<input name="attachment" type="file">') });
  fixture.web(formDomain, "/forms/payment", { headers: html, body: form("/forms/submit", 'method="post"', '<input name="card_number">') });
  fixture.web(formDomain, "/forms/script", { headers: html, body: '<form onsubmit="return false"><input type="email" name="email"><button type="button">Send</button></form>' });
  fixture.web(formDomain, "/forms/email-only", { headers: html, body: '<form action="/forms/submit" method="post"><input type="email" name="email"><button>Send</button></form>' });

  for (const suffix of ["", "/multipart", "/options", "/token", "/get", "/one", "/two"]) {
    fixture.web(formDomain, "/forms/submit" + suffix, call => ({
      status: rejected ? 422 : suffix === "/multipart" ? 303 : 200,
      ...(suffix === "/multipart" ? { headers: { location: "/forms/thank-you" } } : {}),
      stream(response) {
        void values(call).then(async parsed => {
          const valid = Boolean(parsed.email && parsed.message?.includes("Mettles test key:")) &&
            (suffix !== "/token" || Boolean(parsed.csrf && sessions.delete(parsed.csrf) && call.cookie?.includes(`fixture-session=${parsed.csrf}`))) &&
            (suffix !== "/options" || (parsed.topic === "support" && parsed.agreed === "1"));
          const lead = { path: call.path, values: parsed, cookie: call.cookie, valid };
          leads.push(lead);
          response.end("Thanks");
          if (valid && receive) await deliver?.(lead);
        }).catch(() => response.destroy());
      },
    }));
  }
  return {
    leads,
    mode(value: "deliver" | "miss" | "down" | "reject") {
      receive = value === "deliver";
      rejected = value === "reject";
      basic(value === "down");
    },
    reset() {
      receive = true;
      rejected = false;
      leads.length = 0;
      basic();
    },
  };
}
