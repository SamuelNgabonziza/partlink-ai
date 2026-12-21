import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, identity: string) {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill(identity + "@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
}

test("an account registers a private supplier business and keeps existing access boundaries", async ({ page, browser }) => {
  test.skip(process.env.PARTLINK_SOURCING_DB_TEST !== "1", "Requires the isolated PostgreSQL sourcing fixture");
  await page.goto("/account/supplier");
  await expect(page).toHaveURL(/\/auth\/sign-in/);
  await signIn(page, "outsider");
  await page.getByRole("navigation", { name: "Application navigation" }).getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("link", { name: "Supplier business profile and verification", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Supplier business profile", exact: true })).toBeVisible();
  await expect(page.getByText("Not submitted")).toBeVisible();
  await page.getByLabel("Business name").fill("Synthetic Phase 12A Parts");
  await page.getByLabel("Business email").fill("parts-12a@example.invalid");
  await page.getByLabel("Country code").fill("ug");
  await page.getByLabel("Town or city").fill("Kampala");
  await page.getByLabel("Service areas").fill("Kampala, KAMPALA");
  await page.getByRole("checkbox", { name: "Laptops", exact: true }).check();
  await page.getByRole("checkbox", { name: "Keyboards", exact: true }).check();
  await page.getByRole("button", { name: "Save business profile", exact: true }).click();
  await expect(page.getByRole("region", { name: "Register your business", exact: true }).getByRole("alert")).toContainText("distinct service areas");
  await expect(page.getByLabel("Business name")).toHaveValue("Synthetic Phase 12A Parts");
  await page.getByLabel("Service areas").fill("Kampala, Wakiso");
  await page.getByRole("button", { name: "Save business profile", exact: true }).click();
  await expect(page.getByText("Business profile saved.", { exact: true })).toBeVisible();
  await expect(page.getByText("Pending review", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open your sourcing inbox" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Business email")).toHaveValue("parts-12a@example.invalid");
  await expect(page.getByRole("checkbox", { name: "Keyboards", exact: true })).toBeChecked();
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("link", { name: "Manage your private catalogue" }).click();
  await expect(page.getByRole("button", { name: "Preview extraction" })).toBeVisible();

  const other = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
  try {
    const second = await other.newPage();
    await signIn(second, "supplier");
    await second.goto("/account/supplier");
    await expect(second.getByLabel("Business email")).toHaveValue("");
    await expect(second.getByText("Not submitted")).toBeVisible();
    await expect(second.getByRole("link", { name: "Open your sourcing inbox" })).toBeVisible();
  } finally {
    await other.close();
  }
});
