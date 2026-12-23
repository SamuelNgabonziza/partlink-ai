import type { AuthField } from "../components/auth-form";
import { experience } from "./input";
import { experienceLabels } from "./workspace-identity";

export function experienceField(value?: unknown): AuthField {
  return {
    name: "experience",
    label: "Account type",
    value: experience(value) ?? "",
    help: "This personalizes your workspace. Supplier access is granted separately.",
    options: [{ value: "", label: "Select account type" }, ...Object.entries(experienceLabels).map(([value, label]) => ({ value, label }))],
  };
}

export function profileFields(
  metadata: Record<string, unknown>,
  name?: string | null,
  tradingName?: string,
): AuthField[] {
  return [
    { name: "display_name", label: "Display name", value: name ?? "", maxLength: 100, autoComplete: "name", help: "If you represent a supplier, you can use your business name." },
    experienceField(metadata.account_experience),
    ...(tradingName !== undefined
      ? [{ name: "trading_name", label: "Business name", value: tradingName, maxLength: 160, autoComplete: "organization" }]
      : []),
  ];
}
