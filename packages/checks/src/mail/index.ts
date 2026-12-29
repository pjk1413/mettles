import { within } from "../net/limits";
import { networkLimits } from "../net/types";
import { checkDkim } from "./dkim";
import { checkDmarc } from "./dmarc";
import { checkMx } from "./mx";
import { checkSpf } from "./spf";
import type { Lookup, MailFinding, MailInput } from "./types";

export { isSpfRecord } from "./spf";
export { mailInput, type MailFinding, type MailInput, type MailKind, type MailPart } from "./types";

export function checkMail({ domain, selector }: MailInput, dns: Lookup, parent?: AbortSignal): Promise<MailFinding[]> {
  return within(parent, networkLimits.checkMs, signal => {
    const lookup: Lookup = (name, type) => dns(name, type, signal);
    return Promise.all([
      checkSpf(domain, lookup),
      checkMx(domain, lookup),
      checkDmarc(domain, lookup),
      checkDkim(domain, selector, lookup),
    ]);
  });
}
