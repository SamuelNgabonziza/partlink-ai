import { mkdir } from "node:fs/promises";
import { openDisclosure } from "./disclosures";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const artifacts = process.env.PARTLINK_ARTIFACTS ?? "artifacts/phase4";

async function openJob(page: Page) {
  await page.getByRole("button", { name: "New repair job" }).click();
  await expect(page.getByRole("heading", { name: "Identify your device" })).toBeVisible();
}

async function screenshot(page: Page, name: string) {
  await mkdir(artifacts, { recursive: true });
  await page.screenshot({ path: artifacts + "/" + name + ".png", fullPage: true, animations: "disabled" });
}

async function checkAccessibility(page: Page) {
  const report = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(report.violations.map(violation => ({ id: violation.id, nodes: violation.nodes.map(node => node.target) }))).toEqual([]);
}

test("desktop journey from identification to a shared enquiry, quotation and history", async ({ page, context, browserName }) => {
  if (browserName === "webkit") test.setTimeout(120_000);
  await page.setViewportSize({ width: 1366, height: 930 });
  if (browserName === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  } else {
    await page.addInitScript(() => {
      const clipboard = navigator.clipboard;
      if (!clipboard) return;
      const writeText = clipboard.writeText.bind(clipboard);
      clipboard.writeText = async text => {
        await writeText(text);
        document.documentElement.dataset.partlinkCopied = text;
      };
    });
  }
  await context.route("https://wa.me/**", route => route.fulfill({ body: "Intercepted test handoff" }));
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Repair workspace" })).toBeVisible();
  await screenshot(page, "desktop-overview");
  await checkAccessibility(page);

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Remember repair history on this device").check();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await openJob(page);
  await page.getByLabel("Model, part number or request").fill("Touchpad for Arcfield A14, AX-T14-201");
  await page.getByRole("button", { name: "Find matches" }).click();
  await page.getByRole("button", { name: "Confirm Arcfield A14", exact: true }).click();
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Check a few details first", { exact: true })).toBeVisible();
  await expect(page.getByText("Still needed:")).toBeVisible();
  await page.getByLabel("Touchpad connector").selectOption("wide");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Fits the selected configuration", { exact: true })).toBeVisible();
  await page.getByText("View evidence references").click();
  const evidenceLink = page.getByRole("link", { name: /Synthetic service records/ });
  await expect(evidenceLink).toHaveAttribute("href", "/demo-evidence.txt");
  expect((await (await page.request.get("/demo-evidence.txt")).text())).toContain("S-02");
  await screenshot(page, "desktop-compatibility");
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await page.getByLabel("Quantity", { exact: true }).fill("2");
  await openDisclosure(page, "Write a message to a supplier");
  await page.getByLabel("Preferred area").fill("Kampala");
  await page.getByLabel("Additional requirements").fill("Include return terms.");
  await openDisclosure(page, "Write a message to a supplier");
  await page.getByRole("button", { name: "Generate enquiry" }).click();
  await expect(page.getByLabel("Editable enquiry")).toHaveValue(/Documented fixture part: AX-T14-201/);
  await page.getByLabel("Editable enquiry").fill("Amended supplier request.");
  await page.getByRole("button", { name: "Copy enquiry" }).click();
  const expectedEnquiry = /^SIMULATED PARTLINK ENQUIRY.*\n\nAmended supplier request\./;
  const copied = page.getByText("Enquiry copied.", { exact: true });
  if (browserName === "chromium") {
    await expect(copied).toBeVisible();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard.replace(/\r\n/g, "\n")).toMatch(expectedEnquiry);
  } else {
    const fallback = page.getByText(/copy command to copy the selected enquiry/);
    await expect(copied.or(fallback)).toBeVisible();
    if (await copied.isVisible()) {
      await expect(page.locator("html")).toHaveAttribute("data-partlink-copied", expectedEnquiry);
    } else {
      const editor = page.getByLabel("Editable enquiry");
      await expect(editor).toBeFocused();
      await expect.poll(() => editor.evaluate((area: HTMLTextAreaElement) =>
        area.value.slice(area.selectionStart, area.selectionEnd))).toMatch(expectedEnquiry);
    }
  }
  const popupPromise = context.waitForEvent("page");
  await page.getByRole("button", { name: "Open WhatsApp" }).click();
  const popup = await popupPromise;
  await expect.poll(() => popup.url()).toContain("https://wa.me/");
  expect(new URL(popup.url()).searchParams.get("text")).toContain("SIMULATED PARTLINK ENQUIRY");
  await popup.close();

  for (const [supplier, cost] of [["Training offer A", "100000"], ["Training offer B", "120000"]] as const) {
    await openDisclosure(page, "Record a supplier reply");
    await page.getByLabel("Supplier label").fill(supplier);
    await page.getByLabel("Price per part").fill(cost);
    await page.getByLabel("Transport for order").fill("10000");
    await page.getByRole("button", { name: "Add supplier response" }).click();
    await expect(page.getByText(supplier, { exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Continue to quotation" }).click();
  await openDisclosure(page, "Change the selected supplier offer");
  const offer = page.getByRole("listitem").filter({ hasText: "Training offer A" });
  await expect(offer).toContainText(/210,000/);
  await page.getByRole("listitem").filter({ hasText: "Training offer B" }).getByRole("button", { name: "Use offer" }).click();
  await openDisclosure(page, "Change the selected supplier offer");
  await offer.getByRole("button", { name: "Use offer" }).click();
  await page.getByLabel("Additional expenses").fill("5000");
  await page.getByLabel("Internal labour cost").fill("20000");
  await page.getByLabel("Customer charge for parts").fill("240000");
  await page.getByLabel("Customer labour charge").fill("40000");
  await page.getByRole("button", { name: "Calculate quotation" }).click();
  const quotation = page.getByRole("region", { name: "Quotation summary" });
  await expect(quotation.getByText(/UGX\s+280,000/)).toBeVisible();
  await expect(quotation.getByText(/UGX\s+45,000/)).toBeVisible();
  await expect(quotation.getByText("16.1%", { exact: true })).toBeVisible();
  await screenshot(page, "desktop-quotation");
  await checkAccessibility(page);
  await page.getByRole("button", { name: "Save repair job" }).click();
  await expect(page.getByText("Repair job saved on this device.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.getByRole("button", { name: "Open job" }).click();
  await expect(page.getByLabel("Candidate part")).toHaveValue("demo-t201");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await expect(page.getByText("Training offer A", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.getByRole("button", { name: "Delete job" }).click();
  await expect(page.getByText("There are no saved repairs.")).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("mobile reflow, keyboard access, invalid input and all compatibility states", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const skipLink = page.getByRole("link", { name: "Skip to content" });
  if (browserName === "webkit") {
    // This WebKit configuration tabs through controls and leaves links out of its default Tab order.
    await skipLink.focus();
  } else {
    await page.keyboard.press("Tab");
  }
  await expect(skipLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await screenshot(page, "mobile-overview");
  await openJob(page);
  await openDisclosure(page, "Scan a device label");
  await page.getByLabel("Label image").setInputFiles({ name: "bad.png", mimeType: "image/png", buffer: Buffer.from("bogus image contents") });
  await expect(page.getByRole("alert").filter({ hasText: "not a supported" })).toBeVisible();
  await openDisclosure(page, "Choose a model from the list");
  await page.getByLabel("Choose manually").selectOption("uncatalogued");
  await page.getByRole("button", { name: "Confirm selection" }).click();
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByRole("region", { name: "Fit check" }).getByText("Device outside the demo catalogue", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Compatibility scope" }).getByText("Unlisted model", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Identify your device/ }).click();
  await openDisclosure(page, "Choose a model from the list");
  await page.getByLabel("Choose manually").selectOption("demo-arcfield-a14");
  await page.getByRole("button", { name: "Confirm selection" }).click();
  await page.getByRole("combobox", { name: "Component", exact: true }).selectOption("keyboard-standalone");
  await page.getByLabel("Candidate part").selectOption("demo-k102");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Not enough evidence to confirm fit", { exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "Component", exact: true }).selectOption("touchpad-assembly");
  for (const [part, connector, verdict] of [
    ["demo-t201", "narrow", "Does not fit"],
    ["demo-t299", "wide", "The evidence disagrees"],
    ["demo-t201", "", "Check a few details first"],
  ]) {
    await page.getByLabel("Candidate part").selectOption(part!);
    await page.getByLabel("Touchpad connector").selectOption(connector!);
    await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
    await expect(page.getByText(verdict!, { exact: true })).toBeVisible();
  }
  await screenshot(page, "mobile-compatibility");
  await page.setViewportSize({ width: 320, height: 760 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await checkAccessibility(page);
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await page.getByLabel("Quantity", { exact: true }).fill("0");
  await openDisclosure(page, "Write a message to a supplier");
  await page.getByRole("button", { name: "Generate enquiry" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "quantity from 1 to 999" })).toBeVisible();
});

test("local storage denial remains usable and data deletion clears saved preferences", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Preferred currency").selectOption("KES");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("Preferred currency")).toHaveValue("KES");
  await page.getByRole("button", { name: "Clear all local data" }).click();
  await page.getByRole("button", { name: "Delete local data" }).click();
  await expect(page.getByText("All local workspace data was cleared.")).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem("partlink.workspace.v1"))).toBeNull();
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage denied by test"); } });
  });
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "Local storage is unavailable" })).toBeVisible();
  await openJob(page);
  await openDisclosure(page, "Choose a model from the list");
  await page.getByLabel("Choose manually").selectOption("demo-northwind-n13");
  await page.getByRole("button", { name: "Confirm selection" }).click();
  await expect(page.getByRole("region", { name: "Compatibility scope" }).getByText("Northwind N13", { exact: true })).toBeVisible();
  await expect(page.getByText("Northwind N13", { exact: true })).toHaveCount(1);
});
