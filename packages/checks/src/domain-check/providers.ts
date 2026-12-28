import { getDomain } from "tldts";

const providers = new Map<string, string>([
  ["cloudflare.com", "Cloudflare"],
  ["domaincontrol.com", "GoDaddy"],
  ["registrar-servers.com", "Namecheap"],
  ["namecheaphosting.com", "Namecheap"],
  ["googledomains.com", "Google Cloud DNS"],
  ["azure-dns.com", "Azure DNS"],
  ["azure-dns.net", "Azure DNS"],
  ["azure-dns.org", "Azure DNS"],
  ["azure-dns.info", "Azure DNS"],
  ["squarespacedns.com", "Squarespace"],
  ["squarespace.com", "Squarespace"],
  ["wixdns.net", "Wix"],
  ["shopify.com", "Shopify"],
  ["digitalocean.com", "DigitalOcean"],
  ["dns-parking.com", "Hostinger"],
  ["hostinger.com", "Hostinger"],
  ["bluehost.com", "Bluehost"],
  ["ui-dns.com", "IONOS"],
  ["ui-dns.de", "IONOS"],
  ["ui-dns.biz", "IONOS"],
  ["ui-dns.org", "IONOS"],
  ["dnsimple.com", "DNSimple"],
  ["nsone.net", "NS1"],
  ["vercel-dns.com", "Vercel"],
  ["netlify.com", "Netlify"],
  ["netlifydns.net", "Netlify"],
]);

export function dnsProvider(names: readonly string[]): string | null {
  const matches = names.map(name => {
    const base = getDomain(name.replace(/\.$/, ""), { extractHostname: false });
    if (!base) return null;
    if (/^awsdns-\d+\.(?:com|net|org|co\.uk)$/.test(base)) return "Route 53";
    return providers.get(base) ?? null;
  });
  return matches.length && matches.every(match => match === matches[0]) ? matches[0]! : null;
}
