import type { AuthField } from "../components/auth-form";
import { experience, componentInterest, type Experience } from "./input";

const labels: Record<Experience, string> = {
  consumer: "Consumer",
  technician: "Technician",
  supplier: "Supplier",
};

export function experienceField(value?: unknown): AuthField {
  return {
    name: "experience",
    label: "Account type",
    value: experience(value) ?? "",
    help: "This personalizes your workspace. Supplier access is granted separately.",
    options: [{ value: "", label: "Select account type" }, ...Object.entries(labels).map(([value, label]) => ({ value, label }))],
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
    {
      name: "component_interest", label: "Supplier component interest (optional)", required: false, supplierInterest: true,
      value: componentInterest(metadata.component_interest) ?? "",
      options: [
        { value: "", label: "No preference" },
        { value: "keyboard", label: "Keyboards" },
        { value: "touchpad", label: "Touchpads" },
      ],
    },
    ...(tradingName !== undefined
      ? [{ name: "trading_name", label: "Business name", value: tradingName, maxLength: 160, autoComplete: "organization" }]
      : []),
  ];
}
