import { openDisclosure } from "./disclosures";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

async function identify(page: Page) {
  await page.getByLabel("Search the repair catalogue").fill("Touchpad for Arcfield A14, AX-T14-201");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: "Confirm Arcfield A14" }).click();
}

async function fit(page: Page) {
  await page.getByLabel("Touchpad connector").selectOption("wide");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Fits the selected configuration", { exact: true })).toBeVisible();
}

test("typing before hydration keeps the query local and preserves it until search is ready", async ({ page, context }) => {
  let unblock!: () => void;
  const blocked = new Promise<void>(resolve => { unblock = resolve; });
  const navigationQueries: string[] = [];
  page.on("request", request => {
    if (request.isNavigationRequest()) navigationQueries.push(new URL(request.url()).search);
  });
  await context.route("**/_next/static/chunks/*.js", async route => { await blocked; await route.continue(); });
  try {
    await page.goto("/", { waitUntil: "commit" });
    const lookup = page.getByLabel("Search the repair catalogue");
    await lookup.fill("Arcfield A14");
    await expect(page.getByRole("button", { name: "Search", exact: true })).toBeDisabled();
    await lookup.press("Enter");
    await expect(lookup).toHaveValue("Arcfield A14");
    await openDisclosure(page, "Explore PartLink tools and local activity");
    await expect(page.getByRole("button", { name: /^PartVision/ })).toHaveCount(0);
    unblock();
    await expect(page.getByRole("button", { name: "Search", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: /^PartVision/ })).toBeVisible();
    await expect(lookup).toHaveValue("Arcfield A14");
    await lookup.press("Enter");
    await expect(page.getByRole("button", { name: "Confirm Arcfield A14", exact: true })).toBeVisible();
    expect(navigationQueries).toEqual([""]);
  } finally {
    unblock();
  }
});

test("offline work, interrupted stage recovery, quotation correction and data protection", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Remember repair history on this device").check();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await identify(page);
  await fit(page);
  await context.setOffline(true);
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await identify(page);
  await fit(page);
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await expect(page.getByText("This step could not load.", { exact: false })).toBeVisible();
  await page.goBack();
  await expect(page.getByText("Fits the selected configuration", { exact: true })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("button", { name: "Retry loading this step" })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Retry loading this step" }).click();
  await expect(page.getByRole("strong").filter({ hasText: /^AX-T14-201$/ })).toBeVisible();
  await openDisclosure(page, "Write a message to a supplier");
  await page.getByRole("button", { name: "Generate enquiry" }).click();
  await expect(page.getByLabel("Editable enquiry")).toHaveValue(/AX-T14-201/);
  await page.getByRole("button", { name: "Continue to quotation" }).click();
  const cost = page.getByLabel("Component cost per unit");
  await expect(cost).toBeVisible();
  await context.setOffline(true);
  await cost.fill("10.50");
  await page.getByLabel("Customer charge for parts").fill("120000");
  await page.getByRole("button", { name: "Calculate quotation" }).click();
  await expect(cost).toBeFocused();
  await expect(cost).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("alert").filter({ hasText: /UGX.*whole amounts/ })).toBeVisible();
  await cost.fill("100000");
  await page.getByRole("button", { name: "Calculate quotation" }).click();
  await expect(page.getByText(/UGX\s+20,000/)).toBeVisible();
  await page.getByRole("button", { name: "Save repair job" }).click();
  await expect(page.getByText("Repair job saved on this device.")).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Remember repair history on this device").uncheck();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("dialog", { name: "Turn off local history?" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByLabel("Remember repair history on this device")).toBeChecked();
  await context.setOffline(false);
  await page.reload();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open job" })).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Remember repair history on this device").uncheck();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await page.getByRole("button", { name: "Turn off and delete history" }).click();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.getByText("There are no saved repairs.")).toBeVisible();
});

test("OCR keeps the crop through cancellation, first-load network failure and retry", async ({ page, context }) => {
  test.setTimeout(95_000);
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  let release!: () => void;
  const blockedWorker = new Promise<void>(resolve => { release = resolve; });
  let first = true;
  let workerRequests = 0;
  await context.route("**/ocr/worker.min.js", async route => {
    workerRequests++;
    if (!first) { await route.continue(); return; }
    first = false;
    await blockedWorker;
    await route.abort();
  });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "New repair job" }).click();
    await openDisclosure(page, "Scan a device label");
    const label = page.getByLabel("Label image");
    await context.setOffline(true);
    await openDisclosure(page, "Scan a device label");
    await page.getByRole("button", { name: "Use a synthetic label" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Image tools could not load" })).toBeVisible();
    const query = page.getByLabel("Model, part number or request");
    await query.fill("Arcfield A14");
    await query.press("Enter");
    await expect(page.getByRole("button", { name: "Confirm Arcfield A14", exact: true })).toBeVisible();
    await context.setOffline(false);
    const oversized = Buffer.alloc(24);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]).copy(oversized);
    oversized.write("IHDR", 12);
    oversized.writeUInt32BE(4001, 16);
    oversized.writeUInt32BE(4001, 20);
    await label.setInputFiles({ name: "large.png", mimeType: "image/png", buffer: oversized });
    await expect(page.getByRole("alert").filter({ hasText: "exceeds 16 megapixels" })).toBeVisible();
    await label.setInputFiles({ name: "damaged.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(21)]) });
    await expect(page.getByRole("alert").filter({ hasText: "could not be opened" })).toBeVisible();
    await openDisclosure(page, "Scan a device label");
    await page.getByRole("button", { name: "Use a synthetic label" }).click();
    await expect(page.getByRole("img", { name: "Cropped label preview" })).toBeVisible();
    const read = page.getByRole("button", { name: "Read cropped label" });
    await read.click();
    await expect.poll(() => workerRequests).toBe(1);
    await page.getByRole("button", { name: "Cancel scan" }).click();
    await expect(page.getByText("Scan cancelled. Your crop is still here.")).toBeVisible();
    release();
    await context.setOffline(true);
    await read.click();
    await expect(page.getByRole("alert").filter({ hasText: "Reconnect to load the reader" })).toBeVisible();
    await context.setOffline(false);
    await read.click();
    await expect(page.getByRole("button", { name: "Confirm Arcfield A14", exact: true })).toBeVisible({ timeout: 35_000 });
    expect(pageErrors).toEqual([]);
  } finally {
    release();
  }
});

test("unreadable saved history is preserved when editing session preferences", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("partlink.workspace.v1", "{unreadable"));
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "Local storage is unavailable or unreadable" })).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Preferred currency").selectOption("USD");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Preferences updated for this session.")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("partlink.workspace.v1"))).toBe("{unreadable");
});
