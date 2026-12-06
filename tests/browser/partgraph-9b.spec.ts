import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { openDisclosure } from "./disclosures";

test("a revision answer rules out one replacement and sends the documented fit to quotation", async ({ page }) => {
  await mkdir("artifacts/partgraph-9b", { recursive: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Repair job", exact: true }).click();
  await page.getByLabel("Model, part number or request").fill("Keyboard for Arcfield X16");
  await page.getByRole("button", { name: "Find matches" }).click();
  await page.getByRole("button", { name: "Confirm Arcfield X16" }).click();
  await page.getByRole("combobox", { name: "Component", exact: true }).selectOption("keyboard-assembly");
  await page.getByLabel("Candidate part").selectOption("demo-x401");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Check a few details first", { exact: true })).toBeVisible();
  const question = page.getByRole("region", { name: "Next configuration question" });
  await expect(question.getByRole("combobox")).toHaveCount(1);
  await expect(question.getByLabel("Hardware revision")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "artifacts/partgraph-9b/desktop-clarification.png", fullPage: true, animations: "disabled" });

  await question.getByLabel("Hardware revision").selectOption("B");
  await expect(page.getByText("Does not fit", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue to supplier enquiry" })).toHaveCount(0);
  await openDisclosure(page, "See other parts with documented evidence");
  await page.getByRole("button", { name: "Review AX-K16-402" }).click();
  await expect(page.getByLabel("Hardware revision")).toHaveValue("B");
  await expect(page.getByText("Check a few details first", { exact: true })).toBeVisible();
  const observations = new Map([
    ["Keyboard connector", "32-pin"], ["Keyboard width (mm)", "280"],
    ["Keyboard layout", "us"], ["Backlight", "present"], ["Keyboard supply voltage", "3.3 V"],
  ]);
  for (let i = 0; i < observations.size; i++) {
    const input = question.getByRole("combobox");
    await expect(input).toBeVisible();
    const label = await input.evaluate(element => (element as HTMLSelectElement).labels?.[0]?.firstChild?.textContent);
    expect(observations.has(label?.trim() ?? "")).toBe(true);
    await input.selectOption(observations.get(label!.trim())!);
  }
  await expect(page.getByText("Fits the selected configuration", { exact: true })).toBeVisible();
  await openDisclosure(page, "View evidence references");
  await expect(page.getByRole("link", { name: /S-06B/ })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "artifacts/partgraph-9b/mobile-confirmed-fit.png", fullPage: true, animations: "disabled" });

  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await openDisclosure(page, "Write a message to a supplier");
  await page.getByRole("button", { name: "Generate enquiry" }).click();
  await expect(page.getByLabel("Editable enquiry")).toHaveValue(/SIMULATED PARTLINK ENQUIRY[\s\S]+AX-K16-402/);
  await openDisclosure(page, "Record a supplier reply");
  await page.getByLabel("Supplier label").fill("Synthetic X16 parts exercise");
  await page.getByLabel("Price per part").fill("85000");
  await page.getByLabel("Transport for order").fill("5000");
  await openDisclosure(page, "Part evidence, condition and availability");
  await page.getByLabel("Reported availability").selectOption("reported");
  await page.getByLabel("Offered fixture part").selectOption("demo-x402");
  await page.getByLabel("Identifier evidence").selectOption("label-reviewed");
  await page.getByRole("button", { name: "Add supplier response" }).click();
  await expect(page.getByText("Recommended training offer", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Quote this offer" }).click();
  await expect(page.getByLabel("Component cost per unit")).toHaveValue("85000");
});
