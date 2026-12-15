import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

async function signIn(page: Page, name: string) {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill(name + "@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
}

async function invitationCode(page: Page) {
  await page.goto("/account/sourcing");
  await page.getByText("Your supplier invitation code", { exact: true }).click();
  return (await page.locator("code").textContent())!.trim();
}

async function importParts(page: Page) {
  await page.goto("/account/catalogue");
  await expect(page.getByText("There are no reviewed records to display.")).toBeVisible();
  await page.getByRole("textbox", { name: "Component list", exact: true }).fill("Manufacturer,Device model,Part number,Category,Connector\nArcfield,Arcfield A14,AX-T14-201,touchpad,wide\nArcfield,Arcfield A14,AX-T14-202,touchpad,narrow");
  await page.getByRole("button", { name: "Preview extraction" }).click();
  await page.getByRole("checkbox", { name: "Confirm reviewed row 2" }).check();
  await page.getByRole("checkbox", { name: "Confirm reviewed row 3" }).check();
  await page.getByLabel("Source name or document reference").fill("Synthetic supplier exercise");
  await page.getByLabel("Data use permission").selectOption("synthetic");
  await page.getByLabel("I have permission to store and use these records privately.").check();
  await page.getByRole("button", { name: "Save 2 reviewed records" }).click();
  await expect(page.getByText("2 reviewed records saved to your private catalogue.")).toBeVisible();
}

async function sendOffer(page: Page, cost: string, updated = false) {
  await page.getByLabel("Catalogue part").selectOption({ label: "AX-T14-201 · Documented compatible" });
  await expect(page.getByLabel("Catalogue part").getByRole("option", { name: /AX-T14-202/ })).toHaveCount(0);
  await page.getByLabel("Price per part (UGX)").fill(cost);
  await page.getByLabel("Delivery cost (UGX)").fill("5000");
  await page.getByRole("combobox", { name: "Availability", exact: true }).selectOption("in-stock");
  await page.getByRole("combobox", { name: "Condition", exact: true }).selectOption("new");
  await page.getByLabel("Estimated delivery days").fill("2");
  await page.getByLabel("Supporting evidence (optional)").fill("Synthetic part number and connector checked on label.");
  await page.getByLabel("Share connector · wide").check();
  await page.getByLabel(/I have permission to share/).check();
  await page.getByRole("button", { name: updated ? "Update offer" : "Send offer", exact: true }).click();
  await expect(page.getByText("Submitted", { exact: false })).toBeVisible();
}

test("a repair starts in the assistant and reaches an accepted supplier quote and History", async ({ page, browser }) => {
  test.skip(process.env.PARTLINK_SOURCING_DB_TEST !== "1", "Requires the isolated PostgreSQL sourcing fixture");
  test.setTimeout(125_000);
  await mkdir("artifacts/phase9c", { recursive: true });
  const contexts = await Promise.all([browser.newContext({ baseURL: "http://127.0.0.1:3100" }), browser.newContext({ baseURL: "http://127.0.0.1:3100" })]);
  try {
    const [supplier, second] = await Promise.all([contexts[0].newPage(), contexts[1].newPage()]);
    await signIn(page, "sourcing-technician");
    await signIn(supplier, "supplier");
    await signIn(second, "supplier-other");
    const code = await invitationCode(supplier);
    const secondCode = await invitationCode(second);
    await importParts(page);
    await importParts(supplier);
    await importParts(second);

    await page.goto("/account/workspace#settings");
    await page.getByLabel("Personalize candidate ranking on this device").check();
    await page.getByRole("button", { name: "Save ranking preferences" }).click();
    await expect(page.getByText("Ranking preferences saved.")).toBeVisible();
    await page.goto("/assistant");
    await page.getByLabel("Repair problem or part number").fill("The touchpad on my Arcfield A14 stopped clicking");
    await page.getByRole("button", { name: "Get guidance" }).click();
    await expect(page.getByText("Local guidance", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Confirm Arcfield A14", exact: true }).click();
    const privateDiscovery = page.locator(".assistant-card").filter({
      has: page.getByText(/Arcfield A14 · Private catalogue/),
    });
    await expect(privateDiscovery.getByRole("button", { name: "Check AX-T14-201", exact: true })).toBeVisible();
    const demoDiscovery = page.locator(".assistant-card").filter({
      has: page.getByText(/Arcfield A14 · Synthetic example/),
    });
    await demoDiscovery.getByRole("button", { name: "Check AX-T14-202", exact: true }).click();
    await expect(page.getByText("Conditional compatibility", { exact: true })).toBeVisible();
    const question = page.getByRole("region", { name: "Configuration question" });
    await expect(question.getByRole("heading", { name: "Touchpad connector" })).toBeVisible();
    await question.getByRole("button", { name: "wide", exact: true }).click();
    await expect(page.getByText("Documented mismatch", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /Review a sourcing draft/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Find alternatives", exact: true }).click();
    await page.getByRole("button", { name: "Check AX-T14-201", exact: true }).click();
    await expect(page.getByText("Documented compatible", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: /Review a sourcing draft/ }).click();
    await expect(page.getByLabel("Device model", { exact: true })).toHaveValue("Arcfield A14");
    await expect(page.getByLabel("Observed specifications")).toHaveValue("connector=wide");
    await page.getByLabel("What should the supplier provide?").fill("Synthetic device. Check the label and confirm delivery.");
    await page.getByLabel("Quantity", { exact: true }).fill("2");
    await page.getByLabel("Delivery area (optional)").fill("Kampala");
    await page.getByLabel("Maximum budget including delivery (optional)").fill("200000");
    await page.getByLabel("I confirm the requested component and the details I entered.").check();
    await page.getByRole("button", { name: "Save private request" }).click();
    await expect(page.getByText("Private draft", { exact: true })).toBeVisible();
    const address = page.url();
    await supplier.goto(address);
    await expect(supplier.getByRole("heading", { name: "Arcfield A14" })).toHaveCount(0);
    async function invite(value: string) {
      await page.getByLabel("Supplier invitation code").fill(value);
      await page.getByLabel(/Share this request, including/).check();
      await page.getByRole("button", { name: "Share with supplier" }).click();
      await expect(page.getByText("Open for offers", { exact: true })).toBeVisible();
    }
    await invite(code);
    await supplier.goto("/account/sourcing");
    await supplier.getByRole("link", { name: "Open request" }).click();
    await expect(supplier.getByRole("heading", { name: "Arcfield A14" })).toBeVisible();
    await supplier.getByLabel("Search your private catalogue").fill("AX-T14-201");
    await supplier.getByRole("button", { name: "Search catalogue" }).click();
    await expect(supplier.getByRole("option", { name: "AX-T14-201 · Documented compatible" })).toHaveCount(1);
    await supplier.screenshot({ path: "artifacts/phase9c/supplier-desktop.png", fullPage: true, animations: "disabled" });
    await sendOffer(supplier, "90000");
    await sendOffer(supplier, "85000", true);

    await second.goto(address);
    await expect(second.getByRole("heading", { name: "Arcfield A14" })).toHaveCount(0);
    await invite(secondCode);
    await expect(page.getByText("Manage invitations (2)")).toBeVisible();
    await second.goto(address);
    await expect(second.getByText("Synthetic Supply", { exact: true })).toHaveCount(0);
    await sendOffer(second, "93000");
    await page.reload();
    const comparisons = page.locator(".sourcing-cards > div");
    await expect(comparisons.first().getByRole("heading", { name: "Synthetic Supply", exact: true })).toBeVisible();
    const preferred = comparisons.filter({ has: page.getByRole("heading", { name: "Synthetic Second Supply", exact: true }) });
    await preferred.getByRole("button", { name: "Prefer this supplier" }).click();
    await expect(comparisons.first().getByRole("heading", { name: "Synthetic Second Supply", exact: true })).toBeVisible();
    await expect(comparisons.first().getByText("Preferred supplier", { exact: true })).toBeVisible();
    await second.getByText("Withdraw your offer", { exact: true }).click();
    await second.getByLabel("Remove this offer from consideration.").check();
    await second.getByRole("button", { name: "Withdraw offer", exact: true }).click();
    await expect(second.getByText(/AX-T14-201.*Withdrawn/)).toBeVisible();

    await page.reload();
    await expect(page.getByText("Preferred supplier", { exact: true })).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(page.getByText(/175,000.*landed for 2/)).toBeVisible();
    await page.screenshot({ path: "artifacts/phase9c/technician-mobile.png", fullPage: true, animations: "disabled" });
    const primary = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Synthetic Supply", exact: true }) });
    await primary.getByLabel("Select these terms and close the request.").check();
    await primary.getByRole("button", { name: "Accept offer", exact: true }).click();
    await expect(page.getByText("Offer selected", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Open selected offer in RepairIQ" }).click();
    await expect(page.getByLabel("Component cost per unit")).toHaveValue("85000");
    await expect(page.getByLabel("Transport expenses")).toHaveValue("5000");
    await page.getByLabel("Customer charge for parts").fill("200000");
    await page.getByLabel("Customer labour charge").fill("0");
    await page.getByRole("button", { name: "Calculate quotation" }).click();
    await expect(page.getByText(/175,000/, { exact: false }).last()).toBeVisible();
    await page.goto("/account/workspace#history");
    const history = page.getByRole("region", { name: "Accepted sourcing estimates" });
    await expect(history.getByText(/AX-T14-201.*175,000 sourcing cost/)).toBeVisible();
    await history.getByRole("link", { name: "Open accepted terms" }).click();
    await expect(page.getByLabel("Component cost per unit")).toHaveValue("85000");
    await supplier.goto(address);
    await expect(supplier.getByText(/Selected by technician/)).toBeVisible();

    await page.getByText("Manage invitations (2)").click();
    const expiredInvite = page.getByRole("listitem").filter({ hasText: "Code ending " + secondCode.slice(-6) });
    await expiredInvite.getByLabel("Remove this supplier’s access.").check();
    await expiredInvite.getByRole("button", { name: "Revoke access" }).click();
    await expect(page.getByText("Manage invitations (1)")).toBeVisible();
    await second.goto(address);
    await expect(second.getByRole("heading", { name: "Arcfield A14" })).toHaveCount(0);

    await page.goto("/assistant");
    await page.getByLabel("Repair problem or part number").fill("Compare my supplier offers");
    await page.getByRole("button", { name: "Get guidance" }).click();
    await page.getByRole("button", { name: "Compare offers for Arcfield A14" }).click();
    await expect(page.getByText("Synthetic Supply", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Calculate from accepted offer" }).click();
    await expect(page.getByText("UGX 175,000", { exact: true })).toHaveCount(2);

    await second.goto("/assistant");
    await second.getByLabel("Repair problem or part number").fill("Compare supplier offers");
    await second.getByRole("button", { name: "Get guidance" }).click();
    await expect(second.getByText("Choose an authorized sourcing request to compare replies.")).toBeVisible();
    await expect(second.getByRole("button", { name: "Compare offers for Arcfield A14" })).toHaveCount(0);
  } finally { await Promise.all(contexts.map(context => context.close())); }
});

test("real-component path reopens accepted costs and prints only the customer quotation", async ({ page, browser, browserName }, testInfo) => {
  test.skip(process.env.PARTLINK_SOURCING_DB_TEST !== "1", "Requires the isolated PostgreSQL sourcing fixture");
  test.setTimeout(90_000);
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
  try {
    const supplier = await context.newPage();
    await signIn(supplier, "supplier-other");
    const code = await invitationCode(supplier);
    await supplier.goto("/account/catalogue");
    await expect(supplier.getByText(/There are no reviewed records to display\.|AX-T14-201/).first()).toBeVisible();
    await supplier.getByRole("textbox", { name: "Component list", exact: true }).fill(
      "Manufacturer,Device model,Part number,Category\nFixtureworks,Bench Q24,Q24-COVER,keyboard");
    await supplier.getByRole("button", { name: "Preview extraction" }).click();
    await supplier.getByRole("checkbox", { name: "Confirm reviewed row 2" }).check();
    await supplier.getByLabel("Source name or document reference").fill("Synthetic fixture for the real-component UI path");
    await supplier.getByLabel("Data use permission").selectOption("original");
    await supplier.getByLabel("I have permission to store and use these records privately.").check();
    await supplier.getByRole("button", { name: "Save 1 reviewed records" }).click();
    await expect(supplier.getByText("1 reviewed records saved to your private catalogue.")).toBeVisible();

    await signIn(page, "technician");
    await page.goto("/account/sourcing?new=1");
    await page.getByLabel("Manufacturer", { exact: true }).fill("Fixtureworks");
    await page.getByLabel("Device model", { exact: true }).fill("Bench Q24");
    await page.getByLabel("Part number (optional)").fill("Q24-COVER");
    await page.getByLabel("What should the supplier provide?").fill("Synthetic fixture exercising the non-training request path.");
    await page.getByLabel("I confirm the requested component and the details I entered.").check();
    await page.getByRole("button", { name: "Save private request" }).click();
    await expect(page.getByText("Private draft", { exact: true })).toBeVisible();
    const address = page.url();
    await page.getByLabel("Supplier invitation code").fill(code);
    await page.getByLabel(/Share this request, including/).check();
    await page.getByRole("button", { name: "Share with supplier" }).click();
    await expect(page.getByText("Open for offers", { exact: true })).toBeVisible();
    await supplier.goto(address);
    await supplier.getByRole("combobox", { name: "Catalogue part" }).selectOption({ label: "Q24-COVER · Verify fit" });
    await supplier.getByLabel("Price per part (UGX)").fill("72000");
    await supplier.getByLabel("Delivery cost (UGX)").fill("2500");
    await supplier.getByLabel(/I have permission to share/).check();
    await supplier.getByRole("button", { name: "Send offer", exact: true }).click();
    await expect(supplier.getByText("Submitted", { exact: false })).toBeVisible();
    await page.reload();
    await page.getByLabel("Select these terms and close the request.").check();
    await page.getByRole("button", { name: "Accept offer", exact: true }).click();
    await expect(page.getByText("Offer selected", { exact: true })).toBeVisible();

    await page.goto("/account/workspace#history");
    const estimate = page.getByRole("region", { name: "Accepted sourcing estimates" }).getByRole("listitem").filter({ hasText: "Bench Q24" });
    await expect(estimate.getByText(/Q24-COVER.*74,500 sourcing cost/)).toBeVisible();
    await estimate.getByRole("link", { name: "Open accepted terms" }).click();
    await expect(page.getByLabel("Component cost per unit")).toHaveValue("72000");
    await expect(page.getByLabel("Transport expenses")).toHaveValue("2500");
    await expect(page.getByText("Provisional estimate. Confirm compatibility before ordering.")).toBeVisible();

    const requestDetails = page.getByText("Synthetic fixture exercising the non-training request path.", { exact: true });
    await expect(requestDetails).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(requestDetails).toBeHidden();
    await expect(page.locator("body > .printable-quote")).toHaveCount(0);
    await page.emulateMedia({ media: "screen" });

    await page.getByLabel("Customer charge for parts").fill("100000");
    await page.getByRole("button", { name: "Calculate quotation" }).click();
    await page.evaluate(() => { window.print = () => { document.documentElement.dataset.printInvoked = "true"; }; });
    await page.getByRole("button", { name: "Print quotation" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-print-invoked", "true");

    await page.emulateMedia({ media: "print", colorScheme: "dark" });
    const quotation = page.getByRole("article", { name: "PartLink AI repair quotation" });
    await expect(quotation).toBeVisible();
    await expect(quotation.locator("dd")).toHaveText(["Bench Q24", "Q24-COVER", "1", /UGX\s+100,000/]);
    await expect(quotation.getByText("Provisional estimate. Confirm compatibility before ordering.")).toBeVisible();
    await expect(requestDetails).toBeHidden();
    await expect(page.getByRole("banner", { includeHidden: true })).toBeHidden();
    await expect(page.locator(".sourcing-hub")).toBeHidden();
    await expect(page.getByText("Estimated gross profit", { exact: true })).toBeHidden();
    expect(await page.locator("body > :visible").evaluateAll(nodes => nodes.map(node => node.className))).toEqual(["printable-quote"]);
    if (browserName === "chromium") {
      await page.pdf({ path: testInfo.outputPath("customer-quotation.pdf"), displayHeaderFooter: true, preferCSSPageSize: true });
    }
    await supplier.goto("/account/workspace#history");
    await expect(supplier.getByRole("region", { name: "Accepted sourcing estimates" })).toHaveCount(0);
  } finally { await context.close(); }
});
