import { displayName, emailAddress, formText } from "../auth/input.ts";

export const deviceCategories = {
  laptop: "Laptops", desktop: "Desktops", phone: "Phones", tablet: "Tablets", console: "Game consoles", other: "Other devices",
} as const;

export const partCategories = {
  keyboard: "Keyboards", touchpad: "Touchpads", display: "Displays", battery: "Batteries",
  charging: "Charging parts", storage: "Storage", memory: "Memory", other: "Other parts",
} as const;

export const businessFields = [
  "business_name", "business_email", "business_phone", "country_code", "locality", "service_areas",
  "device_categories", "part_categories",
] as const;

function readCategories(form: FormData, name: string, options: Record<string, string>) {
  const selected = form.getAll(name);
  const codes = Object.keys(options);
  if (!selected.length || selected.length > codes.length || new Set(selected).size !== selected.length ||
    selected.some(code => typeof code !== "string" || !Object.hasOwn(options, code))) return null;
  return codes.filter(code => selected.includes(code));
}

export function parseBusinessProfile(form: FormData) {
  const business_name = displayName(formText(form, "business_name"), 160);
  const rawEmail = formText(form, "business_email").trim();
  const business_email = rawEmail ? emailAddress(rawEmail) : "";
  const business_phone = formText(form, "business_phone").trim();
  const country_code = formText(form, "country_code").trim().toUpperCase();
  const locality = displayName(formText(form, "locality"), 120);
  const rawAreas = formText(form, "service_areas");
  const service_areas = rawAreas.slice(0, 1001).split(",").map(area => displayName(area, 120));
  const device_categories = readCategories(form, "device_categories", deviceCategories);
  const part_categories = readCategories(form, "part_categories", partCategories);

  if (!business_name) return { error: "Enter a business name of up to 160 characters.", field: "business_name" } as const;
  if ((rawEmail && (!business_email || /[\p{Cc}\p{Cf}]/u.test(business_email))) || (!business_email && !business_phone)) {
    return { error: "Enter a valid business email or supply a business phone.", field: "business_email" } as const;
  }
  if (business_phone && (!/^\+?[0-9 ().-]{7,31}$/.test(business_phone) ||
    !/^\d{7,15}$/.test(business_phone.replace(/\D/g, "")))) {
    return { error: "Enter a business phone with 7 to 15 digits, including the country code if needed.", field: "business_phone" } as const;
  }
  if (!/^[A-Z]{2}$/.test(country_code)) return { error: "Enter a two-letter country code, such as UG.", field: "country_code" } as const;
  if (!locality) return { error: "Enter the town or city your business is based in.", field: "locality" } as const;
  if (rawAreas.length > 1000 || service_areas.length > 8 || service_areas.some(area => !area) ||
    new Set(service_areas.map(area => area.toLowerCase())).size !== service_areas.length) {
    return { error: "Enter one to eight distinct service areas, separated by commas.", field: "service_areas" } as const;
  }
  if (!device_categories) return { error: "Select the types of devices you support.", field: "device_categories" } as const;
  if (!part_categories) return { error: "Select the types of parts you supply.", field: "part_categories" } as const;

  return { data: { business_name, business_email: business_email || null, business_phone: business_phone || null,
    country_code, locality, service_areas, device_categories, part_categories } } as const;
}
