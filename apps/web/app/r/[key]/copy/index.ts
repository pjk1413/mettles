import { domainText } from "./domain";
import { mailText } from "./mail";
import { webText } from "./web";
import type { FindingText } from "./types";

export const findingText = { ...mailText, ...domainText, ...webText };

export function words(code: string): FindingText {
  return findingText[code] ?? { title: "This couldn't be checked", why: "There wasn't enough information to give an answer." };
}
