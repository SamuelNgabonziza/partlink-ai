import { expect, test } from "@playwright/test";

test("opt-in live Gemini browses and refines an isolated marketplace", async ({ browser }, info) => {
  test.skip(process.env.PARTLINK_BROWSER_MARKETPLACE_LIVE !== "1" || process.env.PARTLINK_MARKETPLACE_DB_TEST !== "1",
    "Requires explicit free-tier live evaluation and isolated PostgreSQL");
  test.setTimeout(95_000);
  const supplier = await browser.newContext();
  const guest = await browser.newContext({ colorScheme: "dark", viewport: { width: 390, height: 844 } });
  try {
    const inventory = await supplier.newPage();
    await inventory.goto("/auth/sign-in");
    await inventory.getByLabel("Email address").fill("supplier-marketplace@example.invalid");
    await inventory.getByLabel(/^Password$/).fill("Synthetic-password-5c");
    await inventory.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(inventory.getByRole("heading", { name: "Your account" })).toBeVisible();
    await inventory.goto("/account/supplier/inventory?add=1");
    await inventory.getByLabel("Manufacturer").fill("Synthetic Meter Lab");
    await inventory.getByLabel("Device model").fill("Evaluation Meter");
    await inventory.getByLabel("Part number").fill("LIVE-METER-FIXTURE");
    await inventory.getByLabel("Part category").fill("equipment");
    await inventory.getByLabel("Source name or reference").fill("Isolated synthetic live evaluation");
    await inventory.getByRole("combobox", { name: "Data use permission", exact: true }).selectOption("original");
    await inventory.getByRole("checkbox", { name: /I reviewed this record/ }).check();
    await inventory.getByRole("button", { name: "Save reviewed part", exact: true }).click();
    await inventory.getByRole("link", { name: "Edit inventory for LIVE-METER-FIXTURE" }).click();
    await inventory.getByLabel("Stock quantity").fill("3");
    await inventory.getByLabel("Selling price").fill("125000");
    await inventory.getByRole("combobox", { name: "Currency", exact: true }).selectOption("UGX");
    await inventory.getByRole("combobox", { name: "Availability", exact: true }).selectOption("in-stock");
    await inventory.getByRole("combobox", { name: "Visibility", exact: true }).selectOption("public");
    await inventory.getByLabel("Public component name").fill("Synthetic digital multimeter");
    await inventory.getByRole("checkbox", { name: "I reviewed the part identity and specifications." }).check();
    await inventory.getByRole("checkbox", { name: /I am allowed to publish/ }).check();
    await inventory.getByRole("checkbox", { name: /I approve publishing/ }).check();
    await inventory.getByRole("button", { name: "Save inventory", exact: true }).click();
    await expect(inventory.getByText("Inventory saved.", { exact: true })).toBeVisible();

    const page = await guest.newPage();
    await page.goto("/assistant");
    const startLiveAt = Number(process.env.PARTLINK_BROWSER_MARKETPLACE_LIVE_RESUME ?? "0");
    const consent = page.getByRole("checkbox", { name: /Use Gemini for public marketplace questions/ });
    if (startLiveAt === 0) await consent.check();
    const prompts = [
      "What products are available on PartLink?",
      "I need a digital multimeter.",
      "My budget is UGX 150,000. What can I afford?",
      "Which one would you recommend and why?",
      "Who supplies it, and how can I contact them?",
    ];
    for (const [index, prompt] of prompts.entries()) {
      if (index === startLiveAt) await consent.check();
      const next = page.waitForResponse(response => response.url().endsWith("/api/assistant") && response.request().method() === "POST");
      await page.getByLabel("Repair problem or part number").fill(prompt);
      await page.getByRole("button", { name: "Get guidance", exact: true }).click();
      const response = await next;
      expect(response.ok()).toBeTruthy();
      const { result } = await response.json();
      console.log(JSON.stringify({ turn: index + 1, mode: result.marketplaceMode, model: result.marketplaceModelId,
        filters: result.marketplace?.filters, offers: result.marketplace?.offers?.length, reasons: result.marketplace?.highlights?.map((row: { reason: string }) => row.reason) }));
      if (index >= startLiveAt) {
        expect(result.marketplaceMode, "Complete the live tool and explanation path").toBe("gemini");
        expect(result.marketplaceModelId).toMatch(/^gemini-3\.(5|1)-flash-lite$/);
      } else expect(result.marketplaceMode).toBe("local");
      if (index >= 2) {
        expect(result.marketplace.filters.max).toBe("150000");
        expect(result.marketplace.filters.currency).toBe("UGX");
      }
      await expect(page.getByRole("link", { name: "Synthetic digital multimeter" })).toHaveAttribute("href", /\/supplier-offers\/[a-f0-9-]{36}$/);
      await expect(page.getByRole("link", { name: "Synthetic Marketplace Business" })).toHaveAttribute("href", /\/supplier-offers\/suppliers\/[a-f0-9-]{36}$/);
    }
    await expect(page.getByText(/Open the supplier profile from the offer/)).toBeVisible();
    await page.screenshot({ path: info.outputPath("live-gemini-isolated-marketplace.png"), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally { await Promise.all([supplier.close(), guest.close()]); }
});
