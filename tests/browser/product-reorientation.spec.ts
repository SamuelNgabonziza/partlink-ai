import { expect, test, type Page } from "@playwright/test";

async function ask(page: Page, message: string) {
  await page.getByLabel("Repair problem or part number").fill(message);
  await page.getByRole("button", { name: "Get guidance", exact: true }).click();
}

test("guest repair assistance carries a keyboard answer into a useful next step", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/assistant");
  await ask(page, "My laptop keyboard is not responding.");
  await expect(page.getByText("Is the affected keyboard built into the laptop, or is it an external USB keyboard?")).toBeVisible();
  const outgoing = page.waitForRequest(request => request.url().endsWith("/api/assistant") && request.method() === "POST");
  await ask(page, "USB.");
  const payload = (await outgoing).postDataJSON();
  expect(payload.conversation).toEqual({ topic: "keyboard-fault" });
  expect(payload).not.toHaveProperty("history");
  await expect(page.getByRole("heading", { name: "Check the external keyboard" })).toBeVisible();
  await expect(page.getByText(/reconnect it directly/)).toBeVisible();
  await expect(page.getByText("Local guidance", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("mobile-keyboard-followup.png"), fullPage: true });
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByRole("heading", { name: "Check the external keyboard" })).toHaveCount(0);
});

test("signed-in catalogue guidance links to the private importer", async ({ page }, info) => {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill("supplier@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  await page.goto("/assistant");
  await ask(page, "How do I upload my catalogue?");
  await expect(page.getByRole("heading", { name: "Import your parts list" })).toBeVisible();
  const importer = page.getByRole("link", { name: "Open private catalogue" });
  await expect(importer).toHaveAttribute("href", "/account/catalogue");
  await page.screenshot({ path: info.outputPath("desktop-catalogue-guidance.png"), fullPage: true });
  await importer.click();
  await expect(page.getByRole("heading", { name: /Add your component list/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to repair workspace" })).toBeVisible();
  if (process.env.PARTLINK_BROWSER_CUSTOMER_DATA === "1") await expect(page.getByRole("button", { name: "Try a synthetic list" })).toHaveCount(0);
});

test("normal assistant leaves unsupported identifiers unconfirmed and has no demo entry point", async ({ page }) => {
  test.skip(process.env.PARTLINK_BROWSER_CUSTOMER_DATA !== "1", "Run in customer-data mode");
  await page.goto("/assistant");
  await expect(page.getByRole("button", { name: "Try a synthetic example" })).toHaveCount(0);
  await ask(page, "Identify the Lenovo ThinkPad T480");
  await expect(page.getByRole("region", { name: "Identify the device" }).getByText(/Compatibility remains unconfirmed/)).toBeVisible();
  const response = page.waitForResponse(value => value.url().endsWith("/api/assistant") && value.request().method() === "POST");
  await ask(page, "Identify Arcfield A14");
  expect((await response).ok()).toBeTruthy();
  await expect(page.getByRole("region", { name: "Identify the device" }).getByText(/Compatibility remains unconfirmed/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Confirm Arcfield/ })).toHaveCount(0);
});

test("mobile marketplace starts with search and exposes advanced filters on demand", async ({ page }, info) => {
  test.skip(process.env.PARTLINK_MARKETPLACE_DB_TEST !== "1", "Requires isolated PostgreSQL marketplace fixtures");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/supplier-offers");
  const search = page.getByRole("region", { name: "Find parts" });
  await expect(search.getByRole("searchbox", { name: "Search parts" })).toBeVisible();
  await expect(search.getByLabel("Manufacturer")).toBeHidden();
  await expect(page.getByText(/No supplier offers are published yet/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("mobile-marketplace-empty.png"), fullPage: true });
  await search.getByText("More filters", { exact: true }).click();
  await expect(search.getByLabel("Manufacturer")).toBeVisible();
  await search.getByRole("searchbox", { name: "Search parts" }).fill("NO-SUCH-PUBLISHED-OFFER");
  await search.getByRole("button", { name: "Search offers" }).click();
  await expect(page.getByText(/No published offers match your search/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
test("ordinary mobile workspace excludes legacy fixtures and allows manual sourcing", async ({ page }) => {
  test.skip(process.env.PARTLINK_BROWSER_CUSTOMER_DATA !== "1", "Run in customer-data mode");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/guest");
  await expect(page.getByText(/Arcfield|AX-T14-201|Demo catalogue/)).toHaveCount(0);
  await page.getByRole("button", { name: "New repair job" }).click();
  await expect(page.getByRole("button", { name: "Use a synthetic label" })).toHaveCount(0);
  await page.getByLabel("Model, part number or request").fill("Arcfield A14");
  await page.getByRole("button", { name: "Find matches" }).click();
  await expect(page.getByText(/reviewed catalogue is unavailable|No reviewed device catalogue/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm Arcfield A14" })).toHaveCount(0);
  await page.getByText("Choose a model from the list").click();
  await page.getByLabel("Choose manually").selectOption("uncatalogued");
  await page.getByRole("button", { name: "Confirm selection" }).click();
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Device outside the reviewed catalogue")).toBeVisible();
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await page.getByText("Record a supplier reply", { exact: true }).click();
  await expect(page.getByLabel("Supplier label")).toBeVisible();
  await expect(page.getByLabel("Simulated offer")).toHaveCount(0);
  expect((await page.request.get("/demo-evidence.txt")).status()).toBe(404);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
