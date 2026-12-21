import { expect, test, type Page } from "@playwright/test";

const desktop = { width: 1440, height: 900 };
const tablet = { width: 834, height: 1112 };
const android = { width: 390, height: 844 };
const sizes = [desktop, tablet, android];

async function signIn(page: Page, email: string) {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/home$|\/onboarding/);
}

async function checkScreens(page: Page, paths: string[], save: (path: string) => string, captures: string[]) {
  const blocked: string[] = [];
  for (const [index, route] of paths.entries()) {
    await page.setViewportSize(desktop);
    const response = await page.goto(route);
    if (route !== "/") expect(new URL(page.url()).pathname).toBe(route.split(/[?#]/)[0]);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible();
    if (response) expect(response.status()).toBeLessThan(400);
    for (const viewport of sizes) {
      await page.setViewportSize(viewport);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      if (scrollWidth > viewport.width + 1) blocked.push(route + " @ " + viewport.width + " (" + scrollWidth + ")");
      if (captures.includes(route) && viewport !== tablet) {
        await page.screenshot({ path: save(index + "-" + viewport.width + ".png"), animations: "disabled" });
      }
    }
  }
  expect(blocked).toEqual([]);
}

test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1", "Uses the isolated loopback auth and database fixtures");

test("public and guest screens fit desktop, tablet and Android", async ({ page }, info) => {
  test.setTimeout(120_000);
  await checkScreens(page, ["/", "/about", "/guest#repair/identify", "/guest#history", "/guest#settings", "/assistant", "/supplier-offers",
    "/auth/sign-in", "/auth/sign-up", "/auth/forgot", "/auth/verify"], name => info.outputPath(name), ["/guest#repair/identify", "/supplier-offers", "/auth/sign-in"]);
});

test("customer, technician and supplier stay inside their working destinations", async ({ browser, baseURL }, info) => {
  test.setTimeout(120_000);
  const cases = [
    { role: "customer", email: "screen-customer@example.invalid", paths: ["/onboarding", "/home", "/account/quotations", "/account/orders", "/account"] },
    { role: "technician", email: "technician@example.invalid", paths: ["/home", "/assistant", "/account/workspace#repair/identify", "/account/workspace#history", "/account/workspace#settings",
      "/account/catalogue", "/account/sourcing", "/account/quotations", "/account/orders", "/account"] },
    { role: "supplier", email: "supplier-marketplace@example.invalid", paths: ["/home", "/account/supplier",
      "/account/supplier/inventory", "/account/supplier/inventory?add=1", "/account/catalogue", "/account/quotations", "/account/orders"] },
  ];
  for (const { role, email, paths } of cases) {
    const page = await browser.newPage(baseURL ? { baseURL } : {});
    try {
      await signIn(page, email);
      if (role === "customer" && new URL(page.url()).pathname === "/onboarding") {
        await checkScreens(page, ["/onboarding"], name => info.outputPath(role + "-setup-" + name), ["/onboarding"]);
        await page.getByLabel("Display name").fill("Synthetic profile");
        await page.getByLabel("Account type").selectOption("consumer");
        await page.getByRole("button", { name: "Save profile" }).click();
        await expect(page).toHaveURL(/\/home\?status=profile-saved$/);
      }
      await checkScreens(page, paths.filter(route => route !== "/onboarding"), name => info.outputPath(role + "-" + name),
        ["/home", "/account", "/account/workspace#repair/identify", "/account/sourcing", "/account/supplier/inventory", "/account/supplier/inventory?add=1", "/account/quotations", "/account/orders"]);
      await page.setViewportSize(desktop);
      await expect(page.getByRole("navigation", { name: "Application navigation" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Application navigation" }).getByRole("link", { name: "Supplier workspace" })).toHaveCount(role === "supplier" ? 1 : 0);
      if (role === "customer") {
        await page.goto("/account?next=%2Faccount%2Forders");
        await expect(page.getByRole("region", { name: "Account security" })).toBeVisible();
        await page.getByLabel("Display name").fill("Updated synthetic profile");
        await page.getByRole("button", { name: "Save profile" }).click();
        await expect(page).toHaveURL(/\/account\/orders\?status=profile-saved$/);
        await expect(page.getByText("Profile saved.", { exact: true })).toBeVisible();
        await expect(page.locator(".application-topbar").getByLabel("Account menu for Updated synthetic profile")).toBeVisible();
      }
      if (role === "technician") {
        await page.goto("/account/workspace#repair/identify");
        await page.getByRole("button", { name: "Find an action" }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("button", { name: "Find an action" })).toBeFocused();
      }
    } finally {
      await page.close();
    }
  }
});
