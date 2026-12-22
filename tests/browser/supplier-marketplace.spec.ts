import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, user: string) {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill(user + "@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
}

test("a verified supplier publishes a reviewed offer, a technician can draft a request, and withdrawal removes it", async ({ page, browser }) => {
  test.setTimeout(110_000);
  test.skip(process.env.PARTLINK_MARKETPLACE_DB_TEST !== "1", "Requires isolated marketplace fixtures");
  await signIn(page, "supplier-marketplace");
  await page.goto("/account/supplier/inventory?add=1");
  await page.getByLabel("Manufacturer").fill("Synthetic Market Maker");
  await page.getByLabel("Device model").fill("Synthetic L14");
  await page.getByLabel("Part number").fill("LOCAL-MKT-12C");
  await page.getByLabel("Part category").fill("keyboard");
  await page.getByLabel("Source name or reference").fill("Synthetic original-publication fixture");
  await page.getByRole("combobox", { name: "Data use permission", exact: true }).selectOption("original");
  await page.getByRole("checkbox", { name: /I reviewed this record/ }).check();
  await page.getByRole("button", { name: "Save reviewed part", exact: true }).click();
  await expect(page.getByText(/Reviewed part added/)).toBeVisible();
  await page.getByRole("link", { name: "Edit inventory for LOCAL-MKT-12C" }).click();
  await page.getByLabel("Stock quantity").fill("7");
  await page.getByLabel("Selling price").fill("120.50");
  await page.getByRole("combobox", { name: "Currency", exact: true }).selectOption("KES");
  await page.getByRole("combobox", { name: "Availability", exact: true }).selectOption("in-stock");
  await page.getByRole("combobox", { name: "Visibility", exact: true }).selectOption("public");
  await page.getByLabel("Technical specifications", { exact: true }).fill("connector=wide\ninternal_notes=private annotations");
  await page.getByLabel("Public component name").fill("Synthetic market keyboard");
  await page.getByRole("checkbox", { name: "I reviewed the part identity and specifications." }).check();
  await page.getByRole("checkbox", { name: /I am allowed to publish/ }).check();
  await page.getByRole("checkbox", { name: /I approve publishing/ }).check();
  await page.getByRole("checkbox", { name: /I declare that this part fits/ }).check();
  await page.getByRole("button", { name: "Save inventory", exact: true }).click();
  await expect(page.getByText("Inventory saved.", { exact: true })).toBeVisible();

  const guest = await browser.newContext({ colorScheme: "dark", viewport: { width: 320, height: 800 } });
  const buyer = await browser.newContext();
  try {
    const market = await guest.newPage();
    await market.goto("/supplier-offers");
    await expect(market.getByRole("heading", { name: "Supplier marketplace" })).toBeVisible();
    await market.getByRole("searchbox", { name: "Search parts" }).fill("LOCALMKT12C");
    await market.getByText("More filters", { exact: true }).click();
    await market.getByRole("combobox", { name: "Currency", exact: true }).selectOption("USD");
    await market.getByRole("button", { name: "Search offers" }).click();
    await expect(market.getByText(/No (?:published offers match your search|supplier offers are published yet)/)).toBeVisible();
    await market.locator("summary").filter({ hasText: "More filters" }).click();
    await market.getByRole("combobox", { name: "Currency", exact: true }).selectOption("KES");
    await market.getByRole("textbox", { name: "Supplier town or country code" }).fill("Kampala");
    await market.getByRole("button", { name: "Search offers" }).click();
    await expect(market.getByText("Exact part identifier match")).toBeVisible();
    expect(await market.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(await market.getByRole("heading", { name: "Supplier marketplace" }).evaluate(el => getComputedStyle(el).fontFamily)).toMatch(/Nunito/i);
    await market.getByRole("link", { name: "Synthetic market keyboard" }).click();
    await expect(market.getByRole("heading", { name: "Synthetic market keyboard" })).toBeVisible();
    await expect(market.getByText(/Independent compatibility is unconfirmed/)).toBeVisible();
    await market.getByText("Published specifications", { exact: true }).click();
    await expect(market.getByText("wide", { exact: true })).toBeVisible();
    await expect(market.getByText(/private annotations|marketplace-private|7 units|Private service area/i)).toHaveCount(0);
    await market.screenshot({ path: test.info().outputPath("product-detail-android.png"), fullPage: true });
    const offerPath = new URL(market.url()).pathname;
    const supplierLink = market.getByRole("link", { name: "Synthetic Marketplace Business" });
    const supplierPath = await supplierLink.getAttribute("href");
    await supplierLink.click();
    await expect(market.getByRole("heading", { name: "Synthetic Marketplace Business" })).toBeVisible();
    await market.screenshot({ path: test.info().outputPath("supplier-detail-android.png"), fullPage: true });

    const home = await buyer.newPage();
    await home.setViewportSize({ width: 1440, height: 960 });
    await signIn(home, "technician");
    const catalogue = home.getByRole("region", { name: "Recent marketplace listings" });
    await expect(catalogue.getByRole("link", { name: "Synthetic market keyboard" })).toHaveAttribute("href", offerPath);
    await home.screenshot({ path: test.info().outputPath("catalogue-desktop-isolated.png"), fullPage: true });
    await home.setViewportSize({ width: 390, height: 844 });
    await home.getByRole("link", { name: "List", exact: true }).click();
    await expect(catalogue.locator("ul")).toHaveAttribute("data-view", "list");
    await home.getByRole("link", { name: "Hide photos", exact: true }).click();
    await expect(catalogue.getByText("No supplier photo")).toHaveCount(0);
    expect(await home.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await home.screenshot({ path: test.info().outputPath("catalogue-android-isolated.png"), fullPage: true });
    await home.close();

    const marketAssistantEnabled = process.env.PARTLINK_BROWSER_MARKETPLACE_MODEL === "1";
    const assistant = marketAssistantEnabled ? await guest.newPage() : null;
    async function browse(message: string) {
      if (!assistant) throw new Error("Enable the controlled marketplace provider");
      const reply = assistant.waitForResponse(response => response.url().endsWith("/api/assistant") && response.request().method() === "POST");
      await assistant.getByRole("textbox", { name: "Message PartLink AI" }).fill(message);
      await assistant.getByRole("button", { name: "Send message" }).click();
      expect((await reply).ok()).toBe(true);
    }
    if (assistant) {
      await assistant.goto("/assistant");
      await assistant.getByText("AI preferences", { exact: true }).click();
      await assistant.getByRole("checkbox", { name: /Use Gemini for eligible public questions/ }).check();
      await expect(assistant.locator(".chat-consent")).toHaveJSProperty("open", false);
      await browse("Find me LOCAL-MKT-12C on the marketplace.");
      await expect(assistant.getByText("Controlled model test", { exact: true })).toBeVisible();
      const card = assistant.getByRole("link", { name: "Synthetic market keyboard" });
      await expect(card).toHaveAttribute("href", offerPath);
      await expect(assistant.getByRole("link", { name: "Synthetic Marketplace Business" })).toHaveAttribute("href", supplierPath!);
      await expect(assistant.getByText("Supplier reports it is in stock", { exact: true })).toBeVisible();
      await expect(assistant.getByText(/private annotations|marketplace-private|7 units|Private service area/i)).toHaveCount(0);
      await assistant.screenshot({ path: test.info().outputPath("controlled-marketplace-conversation.png"), fullPage: true });
      await browse("What about under KES 100?");
      await expect(assistant.getByText(/No published offers match this search within KES/)).toBeVisible();
      await expect(card).toHaveCount(0);
      await browse("Under KES 130, with the provider unavailable");
      await expect(assistant.getByText("Local guidance", { exact: true })).toBeVisible();
      await expect(card).toHaveAttribute("href", offerPath);
    }

    const technician = await buyer.newPage();
    await technician.goto(offerPath);
    await technician.getByRole("link", { name: "Draft a sourcing request" }).click();
    await expect(technician.getByRole("heading", { name: "Create a private request" })).toBeVisible();
    await expect(technician.getByRole("textbox", { name: "Part number (optional)", exact: true })).toHaveValue("LOCAL-MKT-12C");
    await expect(technician.getByRole("combobox", { name: "Currency", exact: true })).toHaveValue("KES");
    await technician.getByText("Required specifications", { exact: true }).click();
    await expect(technician.getByRole("textbox", { name: "Observed specifications" })).toHaveValue("");
    await technician.getByLabel("What should the supplier provide?").fill("Synthetic fixture. Confirm the part label and delivery.");
    await technician.getByRole("checkbox", { name: "I confirm the requested component and the details I entered." }).check();
    await technician.getByRole("button", { name: "Save private request" }).click();
    await expect(technician.getByText("Private draft", { exact: true })).toBeVisible();

    await page.getByRole("combobox", { name: "Visibility", exact: true }).selectOption("private");
    await page.getByRole("checkbox", { name: "I reviewed the part identity and specifications." }).check();
    await page.getByRole("button", { name: "Save inventory", exact: true }).click();
    await expect(page.getByText("Inventory saved.", { exact: true })).toBeVisible();
    await technician.goto("/home");
    await expect(technician.getByRole("link", { name: "Synthetic market keyboard" })).toHaveCount(0);
    for (const path of [offerPath, supplierPath!]) {
      expect((await market.goto(path))?.status()).toBe(404);
      await expect(market.getByRole("heading", { name: "Marketplace page unavailable" })).toBeVisible();
      await expect(market.getByText("LOCAL-MKT-12C", { exact: true })).toHaveCount(0);
    }
    await market.goto("/supplier-offers");
    await expect(market.getByText(/No (?:published offers match your search|supplier offers are published yet)/)).toBeVisible();
    if (assistant) {
      await browse("Find me LOCAL-MKT-12C on the marketplace.");
      await expect(assistant.getByRole("article", { name: "PartLink AI response" }).getByText(/No published offers match this search/)).toBeVisible();
      await expect(assistant.getByRole("link", { name: "Synthetic market keyboard" })).toHaveCount(0);
    }
  } finally { await Promise.all([guest.close(), buyer.close()]); }
});
