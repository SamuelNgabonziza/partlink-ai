import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openDisclosure } from "./disclosures";
import { expectRenderedNunito } from "./nunito";

test("the workspace command name and modal support keyboard navigation", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/guest");
  const trigger = page.getByRole("button", { name: "Find an action", exact: true });
  const dialog = page.getByRole("dialog", { name: "Workspace actions" });
  const search = dialog.getByRole("searchbox");
  await expect(trigger).toHaveAttribute("aria-keyshortcuts", "Control+K Meta+K");
  await expect(page.locator(".command-dialog input")).toHaveCount(0);
  await expect(page.locator(".workspace-tools .module-card")).toHaveCount(0);
  await openDisclosure(page, "Explore PartLink tools and local activity");
  await expect(page.locator(".workspace-tools .module-card")).toHaveCount(5);
  const result = await new AxeBuilder({ page }).include(".command-control").withRules(["label-content-name-mismatch"]).analyze();
  expect(result.violations).toEqual([]);

  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(search).toBeFocused();
  await page.keyboard.type("camera");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await page.keyboard.type("camera");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Scan a device label" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.locator("#label-image")).toBeFocused();
});

test("workspace action search opens the local scan and the crop rotates", async ({ page }) => {
  await page.goto("/guest");
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Workspace actions" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("searchbox")).toBeFocused();
  await dialog.getByRole("searchbox").fill("camera");
  await dialog.getByRole("button", { name: "Scan a device label" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator("#label-image")).toBeFocused();
  await page.getByRole("button", { name: "Use a synthetic label" }).click();
  const crop = page.getByRole("img", { name: "Cropped label preview" });
  await expect(crop).toHaveAttribute("width", "900");
  await page.getByRole("button", { name: "Rotate clockwise" }).click();
  await expect(crop).toHaveAttribute("width", "270");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Rotate clockwise" }).click();
  await expect(crop).toHaveAttribute("width", "900");
  await page.getByRole("button", { name: "Read cropped label" }).click();
  const model = page.getByLabel("Extracted model identifier");
  await expect(model).toHaveValue(/^A[1IL]4-100$/, { timeout: 36_000 });
  await expect(page.getByLabel("Extracted part identifier")).toHaveValue("AX-T14-201");
  await model.fill("A14-100");
  await page.getByRole("button", { name: "Search edited identifiers" }).click();
  await expect(page.getByRole("button", { name: "Confirm Arcfield A14", exact: true })).toBeVisible();
  for (const width of [320, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
  await expectRenderedNunito(page, ".ocr-workstation h2");
});

test("edited manual offer reaches live quotation and print omits internal costs", async ({ page }) => {
  await page.goto("/guest#repair/identify");
  await page.getByLabel("Model, part number or request").fill("Arcfield A14 AX-T14-201");
  await page.getByRole("button", { name: "Find matches" }).click();
  await page.getByRole("button", { name: "Confirm Arcfield A14", exact: true }).click();
  await page.getByLabel("Touchpad connector").selectOption("wide");
  await page.getByRole("button", { name: "Check compatibility" }).click();
  await expect(page.getByText("Reviewed sources", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await openDisclosure(page, "Write a message to a supplier");
  await page.getByLabel("Enquiry template").selectOption("delivery");
  await page.getByRole("button", { name: "Generate enquiry" }).click();
  await expect(page.getByLabel("Editable enquiry")).toHaveValue(/SIMULATED PARTLINK ENQUIRY[\s\S]*estimated delivery date/);

  await openDisclosure(page, "Record a supplier reply");
  await page.getByLabel("Supplier label").fill("Synthetic workshop reply");
  await page.getByLabel("Price per part").fill("90000");
  await page.getByRole("button", { name: "Add supplier response" }).click();
  await page.getByRole("button", { name: "Edit reply from Synthetic workshop reply" }).click();
  await expect(page.getByLabel("Supplier label")).toBeFocused();
  await page.getByLabel("Price per part").fill("80000");
  await page.getByRole("button", { name: "Save supplier response" }).click();
  await page.getByRole("button", { name: "Quote this offer" }).click();
  await expect(page.getByLabel("Component cost per unit")).toHaveValue("80000");
  await page.getByLabel("Customer charge for parts").fill("100000");
  await page.getByRole("button", { name: "Calculate quotation" }).click();
  await expect(page.locator(".customer-quotation")).toContainText(/UGX\s+100,000/);
  await page.getByLabel("Customer charge for parts").fill("110000");
  await expect(page.locator(".customer-quotation")).toContainText(/UGX\s+110,000/);
  await expect(page.locator("body > .printable-quote")).toBeHidden();
  await page.emulateMedia({ media: "print" });
  const document = page.getByRole("article", { name: "PartLink AI repair quotation" });
  await expect(document).toBeVisible();
  await expect(document.getByText("Arcfield A14", { exact: true })).toBeVisible();
  await expect(document.getByText("AX-T14-201", { exact: true })).toBeVisible();
  await expect(document.getByText(/UGX\s+110,000/)).toBeVisible();
  await expect(document.getByText("Synthetic quotation for training only.")).toBeVisible();
  await expect(page.locator(".customer-quotation")).toBeHidden();
  await expect(page.getByText("Estimated gross profit", { exact: true })).not.toBeVisible();
  await expect(page.locator(".quote-sourcing")).toBeHidden();
});
