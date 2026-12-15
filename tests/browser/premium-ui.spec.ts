import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { expectNunitoMatrix, expectRenderedNunito } from "./nunito";

const images = process.env.PARTLINK_PREMIUM_ARTIFACTS ?? "artifacts/phase9f/after";

async function capture(page: Page, name: string) {
  await expectNunitoMatrix(page, name);
  for (const [mode, width] of [["desktop", 1440], ["mobile", 390]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: images + "/" + name + "-" + mode + ".png", fullPage: true, animations: "disabled" });
  }
}

test("the homepage sends a repair question directly to grounded assistant results", async ({ page, browserName }) => {
  await mkdir(images, { recursive: true });
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Repair workspace");
  await capture(page, "home");
  if (browserName === "chromium") await expectRenderedNunito(page, ".premium-hero h1");
  for (const width of [320, 768, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const appearance of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: appearance === "dark" ? "dark" : "light", reducedMotion: "reduce" });
    const a11y = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(a11y.violations.map(item => item.id)).toEqual([]);
  }
  await page.getByLabel("Search the repair catalogue").fill("My Arcfield A14 touchpad stopped clicking");
  await page.getByRole("button", { name: "Ask assistant" }).click();
  await expect(page).toHaveURL(/\/assistant$/);
  await page.getByRole("button", { name: "Confirm Arcfield A14", exact: true }).click();
  await page.getByRole("button", { name: "Check AX-T14-201", exact: true }).click();
  await expect(page.getByText("Conditional compatibility", { exact: true })).toBeVisible();
  await expect(page.getByText("Local guidance", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("partlink.assistant.question"))).toBeNull();
  await capture(page, "assistant-evidence-dark");
  if (browserName === "chromium") await expectRenderedNunito(page, ".assistant-evidence strong");
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/about");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const a11y = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(a11y.violations.map(item => ({ id: item.id, nodes: item.nodes.map(node => node.target) }))).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: "light" });
  await capture(page, "about");
  await page.goto("/auth/sign-in");
  await capture(page, "sign-in");
  await page.goto("/auth/sign-up");
  await capture(page, "sign-up");
  expect(pageErrors).toEqual([]);
});

test("Nunito covers guest entry, email account recovery and onboarding", async ({ page }) => {
  test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1", "Requires isolated authentication fixtures");
  for (const [route, heading] of [
    ["/guest", "Repair workspace"],
    ["/auth/forgot", "Reset your password"],
    ["/auth/verify", "Verify your email"],
    ["/auth/confirm?type=email&token_hash=synthetic-confirm-token", "Confirm your email"],
  ] as const) {
    await page.goto(route);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expectNunitoMatrix(page, route);
  }
  await page.goto("/auth/sign-up");
  await page.getByLabel("Email address").fill("typography-onboarding@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByLabel("Account type").selectOption("consumer");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  await page.goto("/auth/confirm?type=email&token_hash=synthetic-confirm-token");
  await page.getByRole("button", { name: "Confirm email", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
  await expectNunitoMatrix(page, "onboarding");
});

for (const [role, alias] of [["consumer", "outsider"], ["technician", "technician"], ["supplier", "supplier"]]) {
  test("workspace and account visuals for " + role, async ({ page }) => {
    test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1", "Requires isolated authentication fixtures");
    await mkdir(images, { recursive: true });
    await page.goto("/auth/sign-in");
    await page.getByLabel("Email address").fill(alias + "@example.invalid");
    await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/account$/);
    await capture(page, role + "-account");
    await page.goto("/account/workspace");
    await expect(page.getByRole("heading", { name: "Repair workspace" })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Workspace navigation" });
    await expect(nav.getByRole("link", { name: "Sourcing", exact: true })).toHaveCount(role === "technician" ? 1 : 0);
    await expect(nav.getByRole("link", { name: "Inbox", exact: true })).toHaveCount(role === "supplier" ? 1 : 0);
    await capture(page, role + "-workspace");
    await page.emulateMedia({ colorScheme: "dark" });
    await capture(page, role + "-workspace-dark");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Workspace settings" })).toBeVisible();
    await capture(page, role + "-settings");
    await page.goto("/account/catalogue");
    await capture(page, role + "-catalogue");
    await page.goto("/account/sourcing");
    if (process.env.PARTLINK_SOURCING_DB_TEST === "1" && role !== "consumer") {
      await expect(page.getByRole("heading", { name: "PartRadar requests" })).toBeVisible();
    }
    await capture(page, role + "-sourcing");
  });
}
