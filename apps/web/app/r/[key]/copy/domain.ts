import type { FindingText } from "./types";

export const domainText: Record<string, FindingText> = {
  dns_agree: { title: "Name servers: passed", why: "The listed servers answered and agreed." },
  dns_disagree: {
    title: "The name servers disagree", why: "Visitors may receive a different DNS answer depending on the server they reach.",
    steps: ["Compare the zone on each listed name server.", "Publish the same records from the active DNS zone."],
  },
  dns_no_answer: { title: "Name servers couldn't be checked", why: "We couldn't get enough answers from the listed name servers to compare them." },
  cert_valid: { title: "Certificate: passed", why: "The certificate covers the site and is within its valid dates." },
  cert_due: {
    title: "The certificate is close to expiring", why: "Visitors may see a warning after it expires.",
    steps: ["Renew the HTTPS certificate with your host or certificate provider.", "Install the renewed certificate on the site and check its expiry date."],
  },
  cert_soon: {
    title: "The certificate will expire soon", why: "The certificate is within 30 days of expiring.",
    steps: ["Check that automatic renewal is working or schedule a renewal."],
  },
  cert_expired: {
    title: "The certificate has expired", why: "Browsers may stop visitors from reaching the HTTPS page.",
    steps: ["Renew the certificate or issue a replacement.", "Install the renewed certificate and confirm the site serves it."],
  },
  cert_wrong_name: {
    title: "The certificate doesn't cover this name", why: "Browsers check that the certificate matches the domain in the address bar.",
    steps: ["Ask your host for a certificate that includes this exact domain.", "Install it for the site and check the address again."],
  },
  cert_untrusted: {
    title: "The certificate isn't trusted", why: "The site may be using a self-signed certificate or an incomplete certificate chain.",
    steps: ["Check that your host is serving a trusted certificate and its full chain.", "Install the missing chain certificate or replace the untrusted certificate."],
  },
  cert_unavailable: { title: "The certificate couldn't be checked", why: "We couldn't complete an HTTPS connection to inspect the certificate." },
  redirect_https: { title: "Redirects: passed", why: "The address ends on HTTPS." },
  redirect_insecure: {
    title: "The address ends on HTTP", why: "Visitors who type the domain may stay on an unencrypted connection.",
    steps: ["Confirm the site opens over HTTPS.", "Redirect HTTP requests to the matching HTTPS address."],
  },
  redirect_loop: {
    title: "The redirects go in a circle", why: "Visitors can get sent back to an address they already opened.",
    steps: ["Check each hop for a rule that sends it back to an earlier address.", "Update the rule to lead to the final HTTPS address."],
  },
  redirect_limit: {
    title: "There are more than ten redirects", why: "Visitors may give up before the page opens.",
    steps: ["Review your redirect rules.", "Send old addresses directly to the final address where you can."],
  },
  redirect_unavailable: { title: "Redirects couldn't be checked", why: "We couldn't follow the address to a final page." },
  site_answered: { title: "Availability: passed", why: "The site answered from the checker’s location." },
  site_http_error: {
    title: "The home page returned an error", why: "A visitor trying this address may see an error page.",
    steps: ["Open the home page and check the answer from your host.", "Restore the page or correct the server error."],
  },
  connection_refused: {
    title: "The site refused the connection", why: "Visitors may be unable to open this address.",
    steps: ["Check that the site is running and accepting web connections at your host."],
  },
  no_address: {
    title: "The domain has no web address in DNS", why: "Visitors cannot connect until the domain resolves.",
    steps: ["Check the hosting service's required A, AAAA, or CNAME records.", "Restore the required address record in DNS."],
  },
  site_turned_away: { title: "Availability couldn't be checked", why: "The site turned our check away or asked us to slow down." },
  site_timeout: { title: "Availability couldn't be checked", why: "The site took too long to answer this one check." },
  site_unavailable: { title: "Availability couldn't be checked", why: "The checker could not open the page from its location." },
};
