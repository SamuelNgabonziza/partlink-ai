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

test("CatalogSync previews supplier rows locally and saves only the explicitly reviewed offer", async ({ page, browser, browserName }, testInfo) => {
  test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1", "Requires the local account fixture");
  test.setTimeout(90000);
  const artifacts = "artifacts/fortisa/phase10c2";
  await mkdir(artifacts, { recursive: true });
  const endpoint = "/api/account/catalogue";
  await signIn(page, "technician");
  const initial = page.waitForResponse(response => new URL(response.url()).pathname === endpoint && response.request().method() === "GET");
  await page.goto("/account/catalogue");
  const ownedList = await initial;
  const owner = ownedList.request().headers()["x-partlink-account"]!;
  expect(owner).toBeTruthy();
  const base = new URL(page.url()).origin;
  const apiHeaders = { "x-partlink-account": owner, origin: base };
  await expect(page.getByText("Loading your records", { exact: false })).toBeHidden();

  const requests: { path: string; method: string; origin: string }[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    requests.push({ path: url.pathname, method: request.method(), origin: url.origin });
  });
  await page.evaluate(() => {
    const durations: number[] = [];
    Object.assign(window, { catalogSyncLongTasks: durations });
    if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
      new PerformanceObserver(list => durations.push(...list.getEntries().map(entry => entry.duration))).observe({ entryTypes: ["longtask"] });
    }
  });
  const header = "Manufacturer,Device model,Part number,Category,Connector,Price,Currency,Supplier,Offer ID";
  const first = "Fictionlab,Bench C2,LAB-CS-101,touchpad,wide,12000,UGX,Synthetic supplier A,SYN-A";
  const overlongReference = "X".repeat(65);
  const lines = [header, first, first,
    `Fictionlab,Bench C2,LAB_CS_101,touchpad,narrow,75,KES,Synthetic supplier B,${overlongReference}`,
    "Fictionlab,Bench C2,,touchpad,narrow,10,USD,Synthetic supplier C,SYN-C"].join("\n");
  const batch = Array.from({ length: 50 }, (_, i) => `Fictionlab,Bench C2,LAB-ST-${i},touchpad,wide,12000,UGX,Synthetic supplier A,LOAD-${i}`);
  const preview = page.getByRole("region", { name: "2. Review columns and records" });
  const previewButton = page.getByRole("button", { name: "Preview extraction" });
  const field = page.getByRole("textbox", { name: "Component list", exact: true });
  const timing = [];
  for (const [name, text, count] of [["typical", lines, 4], ["maximum", [header, ...batch].join("\n"), 50]] as const) {
    await field.fill(text);
    const start = performance.now();
    await previewButton.click();
    await expect(preview.getByRole("checkbox", { name: /Confirm reviewed row/ })).toHaveCount(count);
    const interactionMs = Math.round(performance.now() - start);
    const longTasks = await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return Reflect.get(window, "catalogSyncLongTasks").splice(0) as number[];
    });
    timing.push({ name, rows: count, interactionMs, longTasks });
  }
  expect(requests.filter(request => request.method !== "GET" || request.origin !== base || !request.path.startsWith("/_next/static/"))).toEqual([]);
  await testInfo.attach("catalogsync-preview-timing", { body: JSON.stringify({ timing, requests }, null, 2), contentType: "application/json" });

  await field.fill(lines);
  await previewButton.click();
  await expect(preview.getByText(/Exact duplicate of row 2/)).toHaveCount(1);
  await expect(preview.getByText(/Conflicting specifications: connector/)).toHaveCount(3);
  await expect(preview.getByText(/Reported prices differ/)).toHaveCount(3);
  await expect(preview.getByText(/Different source identifiers/)).toHaveCount(3);
  await expect(preview.getByText("Supplier offer Synthetic supplier B", { exact: true })).toBeVisible();
  await expect(preview.getByText(/Supplier record ID needs valid text of up to 64 characters. This value will be omitted/)).toBeVisible();
  await expect(preview.getByRole("checkbox", { name: "Confirm reviewed row 4" })).toBeEnabled();
  const correctedChoice = preview.getByRole("checkbox", { name: "Confirm reviewed row 5" });
  await expect(correctedChoice).toBeDisabled();
  const editor = preview.locator("summary").filter({ hasText: "Edit fields or view original row 5" });
  const partField = preview.getByRole("textbox", { name: "Part number", exact: true, includeHidden: true });
  await expect(partField).toHaveCount(0);
  await editor.focus();
  await editor.press("Enter");
  await partField.fill("LAB-NEW-105");
  await expect(correctedChoice).toBeEnabled();
  await partField.clear();
  await expect(correctedChoice).toBeDisabled();
  await editor.press("Enter");
  await expect(partField).toHaveCount(0);
  expect(requests.filter(request => request.method !== "GET")).toEqual([]);
  const beforeSave = await page.request.get(endpoint, { headers: apiHeaders });
  expect((await beforeSave.json()).items.some((row: { partNumber: string }) => /^LAB[-_]CS[-_]101$/.test(row.partNumber))).toBe(false);

  for (const [width, scheme] of [[1440, "light"], [390, "dark"]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    await expect(preview.getByText(/Exact duplicate of row 2/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return { loaded: [...document.fonts].some(font => /nunito/i.test(font.family) && font.status === "loaded"),
        families: ["h1", ".catalogue-review label", ".catalogue-options select", ".catalogai button"].map(selector =>
          getComputedStyle(document.querySelector(selector)!).fontFamily) };
    });
    expect(fonts.loaded).toBe(true);
    for (const family of fonts.families) expect(family.split(",")[0]).toMatch(/nunito/i);
    if (browserName === "chromium") await page.screenshot({ path: `${artifacts}/catalogai-${scheme}-${width}.png`, fullPage: true });
  }
  await page.getByLabel("Source name or document reference").fill("CatalogSync synthetic test data");
  await page.getByRole("combobox", { name: "Data use permission" }).selectOption("synthetic");
  await page.getByLabel("I have permission to store and use these records privately.").check();
  const firstChoice = preview.getByRole("checkbox", { name: "Confirm reviewed row 2" });
  await firstChoice.focus();
  await firstChoice.press("Space");
  await expect(firstChoice).toBeChecked();
  await preview.getByRole("checkbox", { name: "Confirm reviewed row 4" }).check();
  await expect(page.getByText("Select only one record per manufacturer, model and part number.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save 2 reviewed records" })).toBeDisabled();
  await firstChoice.uncheck();
  const post = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === endpoint);
  await page.getByRole("button", { name: "Save 1 reviewed records" }).click();
  await expect(page.getByText("1 reviewed records saved to your private catalogue.")).toBeVisible();
  const requestBody = (await post).postDataJSON();
  expect(requestBody.rows[0].original.cells.slice(-2)).toEqual(["Synthetic supplier B", ""]);
  expect(JSON.stringify(requestBody)).not.toContain(overlongReference);
  const writes = requests.filter(request => request.method !== "GET");
  expect(writes).toEqual([{ path: endpoint, method: "POST", origin: base }]);
  const saved = await page.request.get(endpoint, { headers: apiHeaders });
  expect((await saved.json()).items.find((row: { partNumber: string }) => row.partNumber === "LAB_CS_101"))
    .toMatchObject({ currency: "KES", price: "75", attributes: { connector: "narrow" } });

  const other = await browser.newContext({ baseURL: base });
  try {
    const otherPage = await other.newPage();
    await signIn(otherPage, "supplier");
    expect((await otherPage.request.get(endpoint, { headers: apiHeaders })).status()).toBe(401);
    await otherPage.goto("/account/catalogue");
    await expect(otherPage.getByText("LAB_CS_101", { exact: false })).toHaveCount(0);
  } finally { await other.close(); }
});
