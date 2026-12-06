import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { openDisclosure } from "./disclosures";

const optIn = "Personalize candidate ranking on this device";
const feedback = "Remembered feedback";
const directory = "artifacts/phase9e";

async function signIn(page: Page, alias: string) {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill(alias + "@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
}

async function signOut(page: Page) {
  await page.getByLabel(/^Account menu for /).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/state=signed-out$/);
}

async function lookup(page: Page, query: string) {
  await page.getByLabel("Model, part number or request").fill(query);
  await page.getByRole("button", { name: "Find matches" }).click();
}

test("PartAdapt requires consent and isolates learning between signed-in accounts and the guest workspace", async ({ page }) => {
  test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1", "Requires the local account fixture");
  test.setTimeout(120_000);
  await mkdir(directory, { recursive: true });
  await signIn(page, "technician");
  await page.goto("/account/workspace#settings");
  await expect(page.getByLabel(optIn)).not.toBeChecked();
  await page.getByLabel(optIn).check();
  await page.getByLabel("Preferred component condition").selectOption("refurbished");
  await page.getByLabel("Preferred landed budget").fill("120000");
  await page.getByRole("button", { name: "Save ranking preferences" }).click();
  await expect(page.getByText("Ranking preferences saved.")).toBeVisible();

  await page.getByRole("button", { name: "Repair job", exact: true }).click();
  await lookup(page, "Arcfield A14 and Arcfield A14S");
  const devices = page.getByRole("button", { name: /^Confirm Arcfield A14S?$/ });
  await expect(devices).toHaveText(["Confirm Arcfield A14", "Confirm Arcfield A14S"]);
  await page.getByRole("button", { name: "Confirm Arcfield A14S", exact: true }).click();

  await page.goto("/account/workspace#repair/identify");
  await lookup(page, "Arcfield A14 touchpad");
  await page.getByRole("button", { name: "Confirm Arcfield A14", exact: true }).click();
  await page.getByRole("combobox", { name: "Component", exact: true }).selectOption("touchpad-assembly");
  await page.getByLabel("Candidate part").selectOption("demo-t201");
  await page.getByLabel("Touchpad connector").selectOption("wide");
  await page.getByRole("button", { name: "Check compatibility" }).click();
  await expect(page.getByText("Fits the selected configuration", { exact: true })).toBeVisible();
  await openDisclosure(page, "PartAdapt feedback");
  await page.getByRole("button", { name: "Confirm printed part identifier" }).click();
  await expect(page.getByText("PartAdapt feedback saved on this browser.")).toBeVisible();
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await page.getByRole("button", { name: "Continue to quotation" }).click();
  await openDisclosure(page, "Record a repair outcome");
  await page.getByRole("button", { name: "Confirm repair works" }).click();
  await expect(page.getByText("PartAdapt feedback saved on this browser.").first()).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start a similar repair" })).toBeVisible();

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await openDisclosure(page, feedback);
  await expect(page.getByText("Confirmed completed repair", { exact: true })).toBeVisible();
  await expect(page.getByText("Confirmed model correction", { exact: true })).toBeVisible();
  await page.screenshot({ path: directory + "/desktop-feedback.png", fullPage: true, animations: "disabled" });

  await page.goto("/assistant");
  await openDisclosure(page, "Personalization");
  await page.getByLabel("Use my enabled PartAdapt preferences from this browser").check();
  await page.getByLabel("Repair problem or part number").fill("Compare Arcfield A14 and Arcfield A14S");
  await page.getByRole("button", { name: "Get guidance" }).click();
  await expect(page.getByText("Ranked using your confirmed correction", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Confirm Arcfield A14S?$/ })).toHaveText(["Confirm Arcfield A14S", "Confirm Arcfield A14"]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: directory + "/mobile-personalized-assistant.png", fullPage: true, animations: "disabled" });
  await page.setViewportSize({ width: 1280, height: 900 });

  await signOut(page);
  await page.goto("/guest#settings");
  await expect(page.getByLabel(optIn)).not.toBeChecked();
  await expect(page.getByText(feedback, { exact: true })).toHaveCount(0);
  await signIn(page, "outsider");
  await page.goto("/account/workspace#settings");
  await expect(page.getByLabel(optIn)).not.toBeChecked();
  await expect(page.getByText(feedback, { exact: true })).toHaveCount(0);
  await signOut(page);

  await signIn(page, "technician");
  await page.goto("/account/workspace#settings");
  await expect(page.getByLabel(optIn)).toBeChecked();
  await expect(page.getByLabel("Preferred landed budget")).toHaveValue("120000");
  await openDisclosure(page, feedback);
  await page.getByRole("button", { name: "Forget Confirmed completed repair AX-T14-201" }).click();
  await expect(page.getByText("Confirmed completed repair", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Reset ranking" }).click();
  await expect(page.getByText(feedback, { exact: true })).toHaveCount(0);
  await page.getByLabel(optIn).uncheck();
  await page.getByRole("button", { name: "Save ranking preferences" }).click();
  await expect(page.getByText("Ranking preferences saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(optIn)).not.toBeChecked();
  const scopes = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("partlink.adapt.v1.")));
  expect(scopes).toHaveLength(0);
});
