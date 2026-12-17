import { expect, test } from "@playwright/test";

test("reviewed imports become private supplier inventory and can be edited and filtered", async ({ page, browser }) => {
  test.skip(process.env.PARTLINK_SOURCING_DB_TEST !== "1", "Requires isolated PostgreSQL");
  await page.goto("/account/supplier/inventory");
  await expect(page).toHaveURL(/\/auth\/sign-in/);
  await page.getByLabel("Email address").fill("outsider@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  await page.goto("/account/supplier");
  await page.getByLabel("Business name").fill("Synthetic Phase 12B Parts");
  await page.getByLabel("Business email").fill("stock@example.invalid");
  await page.getByLabel("Country code").fill("UG");
  await page.getByLabel("Town or city").fill("Kampala");
  await page.getByLabel("Service areas").fill("Kampala");
  await page.getByRole("checkbox", { name: "Laptops", exact: true }).check();
  await page.getByRole("checkbox", { name: "Keyboards", exact: true }).check();
  await page.getByRole("button", { name: "Save business profile" }).click();
  await expect(page.getByText("Business profile saved.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Manage supplier inventory" }).click();
  await expect(page.getByText("Add a part in CatalogAI", { exact: false })).toBeVisible();

  await page.getByRole("link", { name: "Add one part" }).click();
  await page.getByLabel("Manufacturer").fill("Synthetic Maker");
  await page.getByLabel("Device model").fill("Synthetic Model");
  await page.getByLabel("Part number").fill("MANUAL-12B");
  await page.getByLabel("Part category").fill("keyboard");
  await page.getByLabel("Source name or reference").fill("Synthetic manual fixture");
  await page.getByLabel("Data use permission").selectOption("synthetic");
  await page.getByRole("checkbox", { name: /I reviewed this record and have permission/ }).check();
  await page.getByRole("button", { name: "Save reviewed part", exact: true }).click();
  await expect(page.getByText(/Reviewed part added/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit inventory for MANUAL-12B" })).toBeVisible();

  await page.getByRole("link", { name: "Import CSV with CatalogAI" }).click();
  await page.getByRole("textbox", { name: "Component list", exact: true }).fill("Manufacturer,Device model,Part number,Category\nSynthetic Maker,Synthetic Model,INV-12B,keyboard");
  await page.getByRole("button", { name: "Preview extraction" }).click();
  await page.getByRole("checkbox", { name: "Confirm reviewed row 2" }).check();
  await page.getByLabel("Source name or document reference").fill("Synthetic stock fixture");
  await page.getByLabel("Data use permission").selectOption("synthetic");
  await page.getByLabel("I have permission to store and use these records privately.").check();
  await page.getByRole("button", { name: /Save 1 reviewed record/ }).click();
  await expect(page.getByText(/1 reviewed record.*saved to your private catalogue/)).toBeVisible();

  await page.goto("/account/supplier/inventory");
  await page.getByRole("link", { name: "Edit inventory for INV-12B" }).click();
  await page.getByLabel("Stock quantity").fill("3");
  await page.getByLabel("Selling price").fill("120.50");
  await page.getByRole("combobox", { name: "Currency", exact: true }).selectOption("KES");
  await page.getByRole("combobox", { name: "Availability", exact: true }).selectOption("in-stock");
  await expect(page.getByRole("combobox", { name: "Visibility", exact: true }).getByRole("option", { name: "Publish offer" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "I reviewed the part identity and specifications." }).check();
  await page.getByRole("button", { name: "Save inventory" }).click();
  await expect(page.getByText("Inventory saved.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit INV-12B" })).toBeVisible();
  await page.getByRole("link", { name: "Close inventory editor" }).click();
  await page.getByLabel("Search stock").fill("INV-12B");
  await page.getByRole("combobox", { name: "Filter stock", exact: true }).selectOption("low");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("1 matching records")).toBeVisible();
  const stockRow = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Edit inventory for INV-12B" }) });
  await expect(stockRow).toContainText("Low stock");
  await expect(stockRow).toContainText(/KES\s*120\.50/);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  const guest = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
  try {
    const publicPage = await guest.newPage();
    await publicPage.goto("/supplier-offers");
    await expect(publicPage.getByText("There are no public offers to display.")).toBeVisible();
    await expect(publicPage.getByText("INV-12B")).toHaveCount(0);
  } finally { await guest.close(); }
});
