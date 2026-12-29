import { createHash } from "node:crypto";
import { parse, type HTMLElement } from "node-html-parser";
import { safeReadPath } from "../net/read-path";
import { markedMessage, type FormEncoding, type FormField } from "./types";

type Method = "GET" | "POST";
export type ParsedForm = {
  index: number; label: string; reason?: string; target?: URL; method?: Method; encoding?: FormEncoding; fingerprint?: string; fields: FormField[];
};

function controlLabel(input: HTMLElement, labels: Map<string, string>, name: string) {
  return (labels.get(input.id) || input.closest("label")?.text.trim() || input.getAttribute("aria-label") || name).slice(0, 120);
}

function fieldsFrom(form: HTMLElement, labels: Map<string, string>): FormField[] {
  const pickedRadios = new Set<string>();
  return form.querySelectorAll("input, select, textarea").slice(0, 100).flatMap((input): FormField[] => {
    const name = input.getAttribute("name");
    if (!name || input.hasAttribute("disabled") || input.closest("fieldset[disabled]")) return [];
    const label = controlLabel(input, labels, name);
    const type = input.getAttribute("type")?.toLowerCase() ?? "text";
    const value = input.getAttribute("value") ?? "";
    const field = { name, label };
    const hints = label + " " + name.replace(/[_-]/gu, " ");
    if (["submit", "button", "reset", "image"].includes(type)) return [];
    if (type === "hidden") return [{ ...field, kind: "hidden", value }];
    if (input.tagName === "SELECT") {
      const option = input.querySelectorAll("option").find(item =>
        !item.hasAttribute("disabled") && !item.closest("optgroup[disabled]") && (item.getAttribute("value") ?? item.text.trim()));
      return option ? [{ ...field, kind: "value", value: option.getAttribute("value") ?? option.text.trim() }] : [];
    }
    if (type === "checkbox") {
      return input.hasAttribute("required") || input.hasAttribute("checked") ? [{ ...field, kind: "value", value: value || "on" }] : [];
    }
    if (type === "radio") {
      if (pickedRadios.has(name)) return [];
      pickedRadios.add(name);
      return [{ ...field, kind: "value", value: value || "on" }];
    }
    if (type === "email" || /e-?mail/iu.test(hints)) return [{ ...field, kind: "email", value: "" }];
    if (type === "tel" || /phone|telephone/iu.test(hints)) return [{ ...field, kind: "phone", value: "555-0100" }];
    if (input.tagName === "TEXTAREA" || /message|comment|inquiry|enquiry|details/iu.test(hints)) {
      return [{ ...field, kind: "message", value: markedMessage }];
    }
    if (/name/iu.test(hints)) return [{ ...field, kind: "name", value: "Mettles Test" }];
    if (type === "number") return [{ ...field, kind: "value", value: input.getAttribute("min") ?? "1" }];
    if (type === "url") return [{ ...field, kind: "value", value: "https://mettles.dev" }];
    return input.hasAttribute("required") ? [{ ...field, kind: "value", value: "Mettles Test" }] : [];
  });
}

function unsupported(form: HTMLElement) {
  if (form.querySelector("[data-sitekey], .g-recaptcha, .h-captcha, .cf-turnstile, input[name*=captcha]")) {
    return "This form has a CAPTCHA.";
  }
  if (form.querySelector('input[type="file"]')) return "This form has a file upload.";
  if (form.querySelector('input[autocomplete^="cc-"], input[name*=card_number], input[name*=cardnumber], input[name*=cvv], iframe[src*=stripe]')) {
    return "This form asks for payment details.";
  }
  if (form.querySelector('input[type="password"]')) return "This form is behind a sign-in.";
  const action = form.getAttribute("action");
  if (/^\s*javascript:/iu.test(action ?? "") || (action === undefined &&
    (form.hasAttribute("onsubmit") || form.querySelector('button[type="button"][onclick], script')))) {
    return "This form can only be sent by a script.";
  }
  return undefined;
}

export function parseForms(html: string, page: URL): ParsedForm[] {
  const document = parse(html);
  const labels = new Map(document.querySelectorAll("label[for]").map(item => [item.getAttribute("for")!, item.text.trim()]));
  return document.querySelectorAll("form").slice(0, 20).map((form, index) => {
    const label = (form.getAttribute("aria-label") || form.getAttribute("name") || `Form ${index + 1}`).slice(0, 120);
    const basic = { index, label, fields: [] };
    const reason = unsupported(form);
    if (reason) return { ...basic, reason };
    let target: URL;
    try {
      target = new URL(form.getAttribute("action") || page.href, page);
    } catch {
      return { ...basic, reason: "This form’s address is invalid." };
    }
    const permittedProtocol = target.protocol === "https:" || (page.protocol === "http:" && target.protocol === "http:");
    if (!permittedProtocol || target.hostname !== page.hostname || target.username || target.password || !safeReadPath(target)) {
      return { ...basic, reason: "This form sends to an address outside the verified site." };
    }
    const method = (form.getAttribute("method") || "get").toUpperCase();
    if (method !== "GET" && method !== "POST") return { ...basic, reason: "This form uses an unsupported method." };
    const encoding = (form.getAttribute("enctype") || "application/x-www-form-urlencoded").toLowerCase();
    const multipart = method === "POST" && encoding === "multipart/form-data";
    if (method === "POST" && !multipart && encoding !== "application/x-www-form-urlencoded") {
      return { ...basic, reason: "This form uses an unsupported encoding." };
    }
    const fields = fieldsFrom(form, labels);
    if (!fields.some(field => field.kind === "message")) {
      return { ...basic, reason: "This form has no message field for a marked test lead." };
    }
    const fingerprint = createHash("sha256").update(JSON.stringify([
      target.origin, target.pathname, method, encoding, form.id, fields.map(({ name, kind }) => [name, kind]),
    ])).digest("hex");
    return { index, label, fields, target, method, encoding: multipart ? "multipart" : "urlencoded", fingerprint };
  });
}
