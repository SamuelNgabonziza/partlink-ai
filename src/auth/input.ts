export const experiences = ["consumer", "technician", "supplier"] as const;
export type Experience = typeof experiences[number];
export const componentInterests = ["keyboard", "touchpad"] as const;
export type ComponentInterest = typeof componentInterests[number];

export type FormState = { error: string; field?: string };
export const initialFormState: FormState = { error: "" };

export function formText(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export function emailAddress(value: string) {
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

export function validPassword(value: string, minimum = 8) {
  return Array.from(value).length >= minimum && new TextEncoder().encode(value).length <= 72;
}

export function displayName(value: string, maximum = 100) {
  const normalized = value.trim();
  return Array.from(normalized).length <= maximum && !/[\p{Cc}\p{Cf}]/u.test(normalized) ? normalized : "";
}

export function experience(value: unknown): Experience | undefined {
  return experiences.find(option => option === value);
}

export function componentInterest(value: unknown): ComponentInterest | undefined {
  return componentInterests.find(option => option === value);
}

export function confirmationType(value: unknown) {
  return value === "email" || value === "recovery" || value === "signup" ? value : undefined;
}

export function linkToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{8,256}$/.test(value);
}
