import type { DomainResult } from "@mettles/checks/domain-check";
import type { LinksResult } from "@mettles/checks/links";
import type { MailFinding } from "@mettles/checks/mail";
import type { SecurityResult } from "@mettles/checks/security";

export type CheckPayloads = {
  mail: { findings: MailFinding[] };
  domain: DomainResult;
  links: LinksResult;
  security: SecurityResult;
};
export type CheckTool = keyof CheckPayloads;
