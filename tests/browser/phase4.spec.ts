import { mkdir } from "node:fs/promises";
import { openDisclosure } from "./disclosures";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const artifacts = process.env.PARTLINK_ARTIFACTS ?? "artifacts/phase4";
const directory = artifacts + (process.env.PARTLINK_TEST_WEBKIT === "1" ? "/webkit" : "/screens");
const accessibilityTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectAccessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(accessibilityTags).analyze();
  expect(result.violations.map(violation => ({ id: violation.id, nodes: violation.nodes.map(node => node.target) }))).toEqual([]);
}

async function beginFitCheck(page: Page) {
  await page.getByLabel("Search the repair catalogue").fill("Touchpad for Arcfield A14, AX-T14-201");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Candidate matches" })).toBeVisible();
}

async function checkFit(page: Page) {
  await page.getByRole("button", { name: "Confirm Arcfield A14", exact: true }).click();
  await page.getByLabel("Touchpad connector").selectOption("wide");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Fits the selected configuration", { exact: true })).toBeVisible();
}

test("search, module shortcuts, progress history and theme controls are functional", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await openDisclosure(page, "Explore PartLink tools and local activity");
  await page.getByRole("button", { name: /^PartAdapt/ }).click();
  await expect(page.getByRole("heading", { name: "Repair history" })).toBeVisible();
  await page.goBack();
  for (const name of ["PartVision", "PartGraph", "PartRadar", "RepairIQ"]) {
    await openDisclosure(page, "Explore PartLink tools and local activity");
    await page.getByRole("button", { name: new RegExp("^" + name) }).click();
    await expect(page.getByRole("heading", { name: "Identify your device" })).toBeVisible();
    if (name !== "PartVision") await expect(page.getByText("Confirm a device to unlock this step.")).toBeVisible();
    await page.goBack();
  }
  await page.getByRole("button", { name: "Scan a device label" }).click();
  await expect(page.getByLabel("Label image")).toBeFocused();
  await page.goBack();
  await beginFitCheck(page);
  await checkFit(page);
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await openDisclosure(page, "Write a message to a supplier");
  await page.getByLabel("Preferred area").fill("Kampala");
  await openDisclosure(page, "Write a message to a supplier");
  await page.getByRole("button", { name: "Generate enquiry" }).click();
  await page.goBack();
  await expect(page.getByText("Fits the selected configuration", { exact: true })).toBeVisible();
  await page.goForward();
  await openDisclosure(page, "Write a message to a supplier");
  await expect(page.getByLabel("Preferred area")).toHaveValue("Kampala");
  await expect(page.getByLabel("Editable enquiry")).toHaveValue(/AX-T14-201/);

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("radio", { name: "System" })).toBeChecked();
  const background = () => page.locator("body").evaluate(body => getComputedStyle(body).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await background()).not.toBe(light);
  await page.getByRole("radio", { name: "Light", exact: true }).check();
  expect(await background()).toBe(light);
  await page.getByRole("button", { name: "Toggle light and dark appearance" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
  await page.reload();
  await expect(page.getByRole("radio", { name: "Dark", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Clear all local data" }).click();
  await expect(page.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByRole("radio", { name: "Dark", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Clear all local data" }).click();
  await page.getByRole("button", { name: "Delete local data" }).click();
  await expect(page.getByRole("radio", { name: "System" })).toBeChecked();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  for (const width of [320, 768, 820, 1024, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByLabel("Search the repair catalogue")).toBeEditable();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest.icons).toEqual(expect.arrayContaining([
    expect.objectContaining({ sizes: "192x192" }),
    expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
  ]));
  for (const path of ["/brand/favicon.svg", "/brand/app-192.png", "/brand/app-512.png"]) {
    expect((await page.request.get(path)).ok()).toBe(true);
  }
});

for (const [layout, width, height] of [["desktop", 1440, 1000], ["mobile", 390, 844]] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`${layout} ${theme} visual and interaction audit`, async ({ page }) => {
      test.setTimeout(110_000);
      await mkdir(directory, { recursive: true });
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const pageErrors: string[] = [];
      page.on("pageerror", error => pageErrors.push(error.message));
      const capture = async (screen: string) => {
        await page.mouse.move(width - 1, height - 1);
        await page.evaluate(() => window.scrollTo(0, 0));
        const dimensions = await page.evaluate(() => ({ actual: document.documentElement.scrollWidth, viewport: innerWidth }));
        expect(dimensions.actual, screen + " horizontal reflow").toBeLessThanOrEqual(dimensions.viewport);
        await page.screenshot({ path: `${directory}/${screen}-${layout}-${theme}.png`, fullPage: true, animations: "disabled" });
      };

      await page.goto("/about");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.getByRole("link", { name: "Modules", exact: true }).click();
      await expect(page).toHaveURL(/#modules$/);
      await page.getByRole("link", { name: "Workflow", exact: true }).click();
      await expect(page).toHaveURL(/#workflow$/);
      await capture("landing");
      if (theme === "dark") await expectAccessible(page);
      await page.getByRole("link", { name: "Try the workspace" }).click();
      await expect(page.getByRole("heading", { name: "Repair workspace" })).toBeVisible();
      await capture("overview");
      if (theme === "dark") await expectAccessible(page);
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByLabel("Remember repair history on this device").check();
      await page.getByRole("button", { name: "Save preferences" }).click();
      await expect(page.getByText("Preferences saved.")).toBeVisible();
      await capture("settings");
      await page.getByRole("button", { name: "Overview", exact: true }).click();

      await beginFitCheck(page);
      await openDisclosure(page, "Scan a device label");
      await page.getByRole("button", { name: "Use a synthetic label" }).click();
      await expect(page.getByRole("img", { name: "Cropped label preview" })).toBeVisible();
      await page.getByRole("button", { name: "Find matches" }).click();
      await capture("partvision");
      await checkFit(page);
      await page.getByText("View evidence references").click();
      await capture("partgraph");
      if (theme === "dark") await expectAccessible(page);
      await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
      await openDisclosure(page, "Write a message to a supplier");
      await page.getByLabel("Preferred area").fill("Kampala");
      await openDisclosure(page, "Write a message to a supplier");
      await page.getByRole("button", { name: "Generate enquiry" }).click();
      for (const [name, cost] of [["Training offer A", "100000"], ["Training offer B", "115000"]]) {
        await openDisclosure(page, "Record a supplier reply");
        await page.getByLabel("Supplier label").fill(name!);
        await page.getByLabel("Price per part").fill(cost!);
        await page.getByLabel("Transport for order").fill("7000");
        await page.getByRole("button", { name: "Add supplier response" }).click();
      }
      await expect(page.getByRole("table", { name: "Recorded supplier prices" })).toBeVisible();
      await capture("partradar");
      await page.getByRole("button", { name: "Remove Training offer B" }).click();
      await expect(page.getByText("Training offer B", { exact: true })).not.toBeVisible();
      await page.getByRole("button", { name: "Continue to quotation" }).click();
      await openDisclosure(page, "Change the selected supplier offer");
      await page.getByRole("button", { name: "Use offer" }).click();
      await page.getByLabel("Internal labour cost").fill("20000");
      await page.getByLabel("Customer charge for parts").fill("130000");
      await page.getByLabel("Customer labour charge").fill("35000");
      await page.getByRole("button", { name: "Calculate quotation" }).click();
      await expect(page.getByText(/UGX\s+38,000/)).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("heading", { name: "Compare your options", exact: true })).toBeVisible();
      await page.goForward();
      await expect(page.getByText(/UGX\s+38,000/)).toBeVisible();
      await capture("repairiq");
      if (theme === "dark") await expectAccessible(page);
      await page.getByRole("button", { name: "Save repair job" }).click();
      await page.getByRole("button", { name: "History", exact: true }).click();
      await page.getByLabel("Search saved repairs").fill("AX-T14-201");
      await expect(page.getByRole("button", { name: "Open job" })).toBeVisible();
      await capture("history");
      await page.getByLabel("Search saved repairs").fill("does not match");
      await expect(page.getByText("No saved repairs match this search.")).toBeVisible();
      await page.getByLabel("Search saved repairs").clear();
      await page.getByRole("button", { name: "Delete job" }).click();
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(page.getByRole("button", { name: "Open job" })).toBeVisible();
      await page.getByRole("button", { name: "Overview", exact: true }).click();
      await capture("overview-populated");
      await page.getByRole("button", { name: "Use device" }).click();
      await expect(page.getByRole("heading", { name: "Find the right replacement" })).toBeVisible();
      expect(pageErrors).toEqual([]);
    });
  }
}
