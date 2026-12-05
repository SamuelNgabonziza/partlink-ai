import { openDisclosure } from "./disclosures";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const firstModel = "Confirm Arcfield A14";
const secondModel = "Confirm Arcfield A14S";

async function search(page: Page, value: string) {
  await page.getByLabel("Model, part number or request").fill(value);
  await page.getByRole("button", { name: "Find matches" }).click();
}

test("PartAdapt learns a confirmed tie correction locally, retains it on reload, and resets it", async ({ page }) => {
  const suggestions = page.getByRole("button", { name: /^Confirm Arcfield A14S?$/ });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("Personalize candidate ranking on this device")).not.toBeChecked();
  await page.getByLabel("Personalize candidate ranking on this device").check();
  await page.getByRole("button", { name: "Save ranking preferences" }).click();
  await expect(page.getByText("Ranking preferences saved.")).toBeVisible();
  await page.getByRole("button", { name: "Repair job", exact: true }).click();
  await search(page, "Arcfield A14 or Arcfield A14S");
  await expect(suggestions).toHaveText([firstModel, secondModel]);
  await page.getByRole("button", { name: secondModel, exact: true }).click();
  await page.reload();
  await search(page, "Keyboard for Arcfield A14S or Arcfield A14");
  await expect(suggestions).toHaveText([secondModel, firstModel]);
  await expect(page.getByText("Ranked using your confirmed correction")).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("partlink.workspace.v1")!));
  expect(stored.preferences.remember).toBe(false);
  expect(Object.values(stored.ranking.corrections)).toEqual(["demo-arcfield-a14s"]);
  expect(JSON.stringify(stored)).not.toContain("Keyboard for");

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Reset ranking" }).click();
  await expect(page.getByText("Ranking preferences saved.")).toBeVisible();
  await page.getByRole("button", { name: "Repair job", exact: true }).click();
  await search(page, "Arcfield A14 and Arcfield A14S");
  await expect(suggestions).toHaveText([firstModel, secondModel]);
});

test("guest takes OCR through evidence, ranked offers, quotation, and saved repair", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Remember repair history on this device").check();
  await page.getByRole("button", { name: "Save preferences", exact: true }).click();
  await page.getByRole("button", { name: "Repair job", exact: true }).click();
  await openDisclosure(page, "Scan a device label");
  await page.getByRole("button", { name: "Use a synthetic label" }).click();
  await page.getByRole("button", { name: "Read cropped label" }).click();
  const candidate = page.getByRole("button", { name: firstModel, exact: true });
  await expect(candidate).toBeVisible({ timeout: 36000 });
  await candidate.click();
  await expect(page.getByLabel("Candidate part")).toHaveValue("");
  await expect(page.getByText(/Label suggestions: AX-T14-201/)).toBeVisible();
  await page.getByLabel("Candidate part").selectOption("demo-t201");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Check a few details first", { exact: true })).toBeVisible();
  await page.getByLabel("Touchpad connector").selectOption("narrow");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Does not fit", { exact: true })).toBeVisible();
  await page.getByLabel("Touchpad connector").selectOption("wide");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Fits the selected configuration", { exact: true })).toBeVisible();
  await page.getByText("View evidence references").click();
  await expect(page.getByText(/evidence requires wide · entered wide/)).toBeVisible();
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await openDisclosure(page, "Write a message to a supplier");
  await page.getByRole("button", { name: "Generate enquiry" }).click();
  await expect(page.getByLabel("Editable enquiry")).toHaveValue(/SIMULATED PARTLINK ENQUIRY[\s\S]+AX-T14-201/);

  for (const { supplier, cost, part } of [
    { supplier: "Training sample with wrong connector", cost: "10000", part: "demo-t202" },
    { supplier: "Training sample with matched label", cost: "85000", part: "demo-t201" },
  ]) {
    await openDisclosure(page, "Record a supplier reply");
    await page.getByLabel("Supplier label").fill(supplier);
    await page.getByLabel("Price per part").fill(cost);
    await page.getByLabel("Transport for order").fill("5000");
    await openDisclosure(page, "Part evidence, condition and availability");
    await page.getByLabel("Reported condition").selectOption("refurbished");
    await page.getByLabel("Reported availability").selectOption("reported");
    await page.getByLabel("Offered fixture part").selectOption(part);
    await page.getByLabel("Identifier evidence").selectOption("label-reviewed");
    await page.getByRole("button", { name: "Add supplier response" }).click();
  }
  const offerRows = page.getByRole("table", { name: "Recorded supplier prices" }).getByRole("row")
    .filter({ has: page.getByRole("button", { name: "Quote this offer" }) });
  const best = offerRows.filter({ hasText: "Training sample with matched label" });
  await expect(offerRows.first()).toContainText("Recommended training offer");
  const blocked = offerRows.filter({ hasText: "Training sample with wrong connector" });
  await expect(blocked).toContainText("Documented mismatch");
  await expect(blocked.getByRole("button", { name: "Quote this offer" })).toBeDisabled();
  await best.getByRole("button", { name: "Quote this offer" }).click();
  await expect(page.getByLabel("Component cost per unit")).toHaveValue("85000");
  await page.getByLabel("Customer charge for parts").fill("120000");
  await page.getByLabel("Customer labour charge").fill("20000");
  await page.getByRole("button", { name: "Calculate quotation" }).click();
  await expect(page.getByText(/UGX\s+50,000/)).toBeVisible();
  await expect(page.getByText("Based on a simulated supplier offer.")).toBeVisible();
  await page.getByRole("button", { name: "Save repair job" }).click();
  await expect(page.getByText("Repair job saved on this device.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.getByRole("button", { name: "Open job" }).click();
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await expect(page.getByText("Recommended training offer", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continue to quotation" }).click();
  await expect(page.getByLabel("Component cost per unit")).toHaveValue("85000");
});
