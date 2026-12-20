const routes = new Set([
  "/account/workspace", "/assistant", "/supplier-offers", "/account/catalogue",
  "/account/sourcing", "/account/quotations", "/account/orders", "/account/supplier", "/account/supplier/inventory",
]);

export const dashboardPath = "/account/workspace";

export function applicationDestination(value: unknown): string {
  if (typeof value !== "string" || value.length > 170) return dashboardPath;
  if (routes.has(value)) return value;
  if (/^\/account\/workspace#(?:overview|history|settings|repair\/identify)$/.test(value)) return value;
  if (/^\/supplier-offers\/(?:suppliers\/)?[a-f0-9-]{36}$/.test(value)) return value;
  return dashboardPath;
}

export function onboardingPath(next: string) {
  return "/onboarding?" + new URLSearchParams({ next: applicationDestination(next) });
}
