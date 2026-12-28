import type { FindingText } from "./types";

export const webText: Record<string, FindingText> = {
  link_works: { title: "The link works", why: "The address opened during the check." },
  link_missing_page: {
    title: "The link leads to a missing page", why: "Visitors may see an error when they open this address.",
    steps: ["Point the link at the current page, or remove it.", "If the page moved, add a redirect from the old address."],
  },
  link_missing_file: {
    title: "The link leads to a missing file", why: "Visitors may not be able to open the file at this address.",
    steps: ["Upload the file again or point the link to its new address.", "Remove the link if the file is no longer available."],
  },
  link_timeout: { title: "The link couldn't be checked", why: "The other site took too long to answer." },
  link_refused: { title: "The link couldn't be checked", why: "The checker couldn't safely open this address." },
  link_turned_away: { title: "The link couldn't be checked", why: "The site refused our check or asked us to slow down." },
  link_unavailable: { title: "The link couldn't be checked", why: "The address did not return an answer we could use." },
  links_checked: { title: "Links checked", why: "The checker looked at the eligible links on this page." },
  links_empty: { title: "No links to check", why: "We found no eligible links on this page." },
  links_not_html: { title: "Links couldn't be checked", why: "The address returned something other than an HTML page." },
  links_page_too_large: { title: "Links couldn't be checked", why: "The page exceeded the two-megabyte read limit." },
  links_page_unavailable: { title: "Links couldn't be checked", why: "The checker couldn't open the page that contains the links." },
  links_page_unreadable: { title: "Links couldn't be checked", why: "The checker couldn't read the page's HTML." },
  header_present: { title: "Header in place", why: "The final HTTPS page returned this protection." },
  header_missing: {
    title: "A security header is missing", why: "The final HTTPS page did not return this protection.",
    steps: ["Open the HTTP header settings at your host or in your application.", "Add the header using the policy that fits your site."],
  },
  hsts_weak: {
    title: "The HTTPS instruction expires too soon", why: "Browsers remember to use HTTPS for less than 180 days.",
    steps: ["Make sure every page works over HTTPS.", "Increase max-age in the Strict-Transport-Security header."],
  },
  frame_unrestricted: {
    title: "Frame protection allows other sites to embed this page", why: "The frame-ancestors rule permits any origin.",
    steps: ["Decide which sites need to embed this page.", "Limit the frame-ancestors rule to those sites."],
  },
  security_checked: { title: "Security headers checked", why: "The checker read the six protections from the final HTTPS response." },
  security_no_https: { title: "Security couldn't be checked", why: "The address did not end on an HTTPS page." },
  security_page_unavailable: { title: "Security couldn't be checked", why: "The checker couldn't read a usable final HTTPS response." },
};

export const headerTitles: Record<string, string> = {
  "strict-transport-security": "Strict-Transport-Security",
  "content-security-policy": "Content-Security-Policy",
  "x-content-type-options": "X-Content-Type-Options",
  "referrer-policy": "Referrer-Policy",
  "permissions-policy": "Permissions-Policy",
  "frame-protection": "Frame protection",
};

export const headerReasons: Record<string, string> = {
  "strict-transport-security": "Always use HTTPS",
  "content-security-policy": "Limits where scripts can load from",
  "x-content-type-options": "Stops browsers guessing file types",
  "referrer-policy": "Controls what other sites learn about your visitors",
  "permissions-policy": "Limits access to the camera, microphone and location",
  "frame-protection": "Stops other sites from embedding yours",
};
