import type { FormChoice } from "@mettles/checks/forms";

export function formFieldRows(choice: FormChoice, address?: string) {
  return choice.fields.map(field => [
    field.label, field.kind === "email" ? address ?? "Your test email address" : field.value,
  ] as const);
}
