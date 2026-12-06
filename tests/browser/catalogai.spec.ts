import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { openDisclosure } from "./disclosures";
import { expectNunitoMatrix } from "./nunito";

async function signIn(page: Page, user: string) {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill(user + "@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
}

test("review an import and find it in PartVision without treating a listing as fit evidence", async ({ page, browser, browserName }) => {
  test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1", "Requires the local account fixture");
  test.setTimeout(90000);
  await mkdir("artifacts/catalogai", { recursive: true });
  const endpoint = "/api/account/catalogue";
  expect((await page.request.get(endpoint)).status()).toBe(401);
  await signIn(page, "technician");
  const entered = page.waitForRequest(request => new URL(request.url()).pathname === endpoint);
  await page.goto("/account/catalogue");
  const owner = (await entered).headers()["x-partlink-account"]!;
  expect(owner).toBeTruthy();
  const base = new URL(page.url()).origin;
  const apiHeaders = { "x-partlink-account": owner, origin: base };
  expect((await page.request.post(endpoint, { headers: apiHeaders, data: { authorized: true, rows: "not an array" } })).status()).toBe(422);
  expect((await page.request.post(endpoint, { headers: { ...apiHeaders, origin: "https://invalid.example" }, data: {} })).status()).toBe(403);

  await page.getByLabel("CSV file").setInputFiles({
    name: "synthetic-parts.csv", mimeType: "text/csv",
    buffer: Buffer.from("Maker|System|MPN|Component Type|Connector\nNorthwind|Northwind N13|NW-K13-311|Keyboard|narrow"),
  });
  await page.getByRole("button", { name: "Preview extraction" }).click();
  const mapping = page.getByRole("region", { name: "2. Review columns and records" });
  await expect(mapping.getByText("Manufacturer, device model and part number are required.")).toBeVisible();
  await mapping.getByRole("combobox", { name: "Device model" }).selectOption({ label: "System" });
  await expect(mapping.getByRole("checkbox", { name: "Confirm reviewed row 2" })).toBeEnabled();

  await page.getByRole("button", { name: "Try a synthetic list" }).click();
  for (const row of [2, 3, 4]) await page.getByRole("checkbox", { name: "Confirm reviewed row " + row }).check();
  const save = page.getByRole("button", { name: "Save 3 reviewed records" });
  await expect(save).toBeDisabled();
  if (browserName === "chromium") await page.screenshot({ path: "artifacts/catalogai/desktop-import-review.png", fullPage: true });
  await page.getByLabel("I have permission to store and use these records privately.").check();
  await save.click();
  await expect(page.getByText("3 reviewed records saved to your private catalogue.")).toBeVisible();
  await page.getByRole("button", { name: "Try a synthetic list" }).click();
  await expect(page.getByText("Duplicate of a saved record. Keep the original.")).toHaveCount(3);
  await expect(page.getByRole("checkbox", { name: "Confirm reviewed row 2" })).toBeDisabled();
  await page.getByLabel("Search reviewed records").fill("WW-TP-15");
  const unmatched = page.getByRole("link", { name: "Check in PartGraph WW-TP-15" });
  await expect(unmatched).toBeVisible();
  const privateHref = (await unmatched.getAttribute("href"))!;
  await unmatched.click();
  await expect(page.getByText("Insufficient information", { exact: true })).toBeVisible();

  await page.goto("/account/workspace#repair/identify");
  await page.getByLabel("Model, part number or request").fill("AX-T14-201");
  await page.getByRole("button", { name: "Find matches" }).click();
  await page.getByRole("region", { name: "PartVision · Private catalogue" })
    .getByRole("link", { name: "Check in PartGraph AX-T14-201" }).click();
  await expect(page.getByLabel("Touchpad connector")).toHaveValue("");
  const evidenceBackedPrivateHref = new URL(page.url()).pathname;
  await page.getByRole("button", { name: "Check compatibility" }).click();
  await expect(page.getByText("Conditional compatibility", { exact: true })).toBeVisible();
  await page.getByLabel("Touchpad connector").selectOption("wide");
  await page.getByRole("button", { name: "Check compatibility" }).click();
  await expect(page.getByText("Documented compatible", { exact: true })).toBeVisible();
  await expectNunitoMatrix(page, "private catalogue compatibility and quoted part details");
  await page.getByRole("link", { name: "Compare simulated offers in PartRadar" }).click();
  await expect(page.getByRole("heading", { name: "Compare your options", exact: true })).toBeVisible();
  await openDisclosure(page, "Write a message to a supplier");
  await page.getByRole("button", { name: "Generate enquiry" }).click();
  await expect(page.getByLabel("Editable enquiry")).toHaveValue(/AX-T14-201/);

  await page.goto("/account/workspace#repair/identify");
  await page.getByLabel("Model, part number or request").fill("AX-T14-299");
  await page.getByRole("button", { name: "Find matches" }).click();
  await page.getByRole("region", { name: "PartVision · Private catalogue" })
    .getByRole("link", { name: "Check in PartGraph AX-T14-299" }).click();
  const connector = page.getByLabel("Touchpad connector");
  await expect(connector).toHaveValue("");
  await connector.selectOption("wide");
  await page.getByRole("button", { name: "Check compatibility" }).click();
  await expect(page.getByText("Conflicting evidence", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  if (browserName === "chromium") await page.screenshot({ path: "artifacts/catalogai/mobile-partgraph-conflict.png", fullPage: true });

  const assistant = "/api/assistant";
  const discovery = await page.request.post(assistant, { headers: apiHeaders, data: { message: "Find part WW-TP-15", task: "catalogue" } });
  expect(discovery.status()).toBe(200);
  const imported = (await discovery.json()).result.discovery.rows.find((row: { label: string }) => row.label === "WW-TP-15");
  expect(imported).toMatchObject({ source: "private" });
  const useImport = { message: "Check the fit", task: "compatibility", privatePartId: imported.privatePartId };
  const unproven = await page.request.post(assistant, { headers: apiHeaders, data: useImport });
  expect((await unproven.json()).result.compatibility.verdict).toBe("insufficient-information");

  const guest = await browser.newContext({ baseURL: base });
  try {
    const other = await guest.newPage();
    await signIn(other, "supplier");
    expect((await other.request.get(endpoint, { headers: apiHeaders })).status()).toBe(401);
    await other.goto("/account/catalogue");
    await expect(other.getByText("There are no reviewed records to display.")).toBeVisible();
    const denied = await other.request.post(assistant, { headers: apiHeaders, data: useImport });
    expect(denied.status()).toBe(401);
    await other.goto(privateHref);
    await expect(other.getByText("WW-TP-15", { exact: false })).toHaveCount(0);
    await other.goto(evidenceBackedPrivateHref);
    await expect(other.getByRole("heading", { name: "PartGraph · Private part check" })).toHaveCount(0);
    await expect(other.getByRole("link", { name: "Compare simulated offers in PartRadar" })).toHaveCount(0);
  } finally { await guest.close(); }
});
