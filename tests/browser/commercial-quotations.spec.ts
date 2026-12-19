import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, user: string) {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill(user + "@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
}

test("a consumer and a verified supplier negotiate, accept, print and hand off a marketplace quotation", async ({ page: buyer, browser, browserName }, info) => {
  test.skip(process.env.PARTLINK_MARKETPLACE_DB_TEST !== "1", "Requires isolated PostgreSQL marketplace fixtures");
  test.setTimeout(70_000);
  const sellerContext = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
  const otherContext = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
  try {
    const seller = await sellerContext.newPage();
    const other = await otherContext.newPage();
    await signIn(seller, "supplier-marketplace");
    await seller.goto("/account/supplier");
    await seller.getByRole("checkbox", { name: /Accept quotation requests/ }).check();
    await seller.getByRole("button", { name: "Save quotation preference" }).click();
    await expect(seller.getByText("Marketplace quotation preference saved.", { exact: true })).toBeVisible();

    await seller.goto("/account/supplier/inventory?add=1");
    await seller.getByLabel("Manufacturer").fill("Synthetic B2B Maker");
    await seller.getByLabel("Device model").fill("Synthetic Bench Q25");
    await seller.getByLabel("Part number").fill("QUOTE-12D");
    await seller.getByLabel("Part category").fill("keyboard");
    await seller.getByLabel("Source name or reference").fill("Synthetic original commercial fixture");
    await seller.getByRole("combobox", { name: "Data use permission", exact: true }).selectOption("original");
    await seller.getByRole("checkbox", { name: /I reviewed this record/ }).check();
    await seller.getByRole("button", { name: "Save reviewed part", exact: true }).click();
    await expect(seller.getByText(/Reviewed part added/)).toBeVisible();
    await seller.getByRole("link", { name: "Edit inventory for QUOTE-12D" }).click();
    await seller.getByLabel("Stock quantity").fill("11");
    await seller.getByLabel("Selling price").fill("120.50");
    await seller.getByRole("combobox", { name: "Currency", exact: true }).selectOption("KES");
    await seller.getByRole("combobox", { name: "Availability", exact: true }).selectOption("in-stock");
    await seller.getByRole("combobox", { name: "Visibility", exact: true }).selectOption("public");
    await seller.getByLabel("Public component name").fill("Synthetic B2B keyboard");
    await seller.getByRole("checkbox", { name: "I reviewed the part identity and specifications." }).check();
    await seller.getByRole("checkbox", { name: /I am allowed to publish/ }).check();
    await seller.getByRole("checkbox", { name: /I approve publishing/ }).check();
    await seller.getByRole("button", { name: "Save inventory", exact: true }).click();
    await expect(seller.getByText("Inventory saved.", { exact: true })).toBeVisible();
    const inventoryLink = seller.url();

    await signIn(buyer, "outsider");
    await buyer.goto("/supplier-offers?q=QUOTE-12D");
    await buyer.getByRole("link", { name: "Synthetic B2B keyboard" }).click();
    await buyer.getByRole("link", { name: "Request a supplier quotation", exact: true }).click();
    await buyer.getByRole("spinbutton", { name: "Requested quantity" }).fill("2");
    await buyer.getByLabel("Additional requirements").fill("Synthetic private requirements to exclude from the PDF.");
    await buyer.getByRole("checkbox", { name: "I reviewed the requested part and terms." }).check();
    await buyer.getByRole("button", { name: "Save private quotation draft", exact: true }).click();
    await expect(buyer.getByText("Private draft", { exact: true })).toBeVisible();
    const requestUrl = buyer.url();

    await seller.goto(requestUrl);
    await expect(seller.getByRole("heading", { name: "QUOTE-12D", exact: true })).toHaveCount(0);
    await buyer.getByRole("checkbox", { name: /I consent to share/ }).check();
    await buyer.getByRole("button", { name: "Send to selected supplier" }).click();
    await expect(buyer.getByText("Requested", { exact: true })).toBeVisible();
    await signIn(other, "supplier-other");
    await other.goto(requestUrl);
    await expect(other.getByRole("heading", { name: "QUOTE-12D", exact: true })).toHaveCount(0);
    await other.goto("/account/quotations");
    await expect(other.getByRole("region", { name: "Supplier quotation inbox", exact: true }).getByText(/No quotation activity/)).toBeVisible();

    await seller.goto("/account/quotations");
    const inbox = seller.getByRole("region", { name: "Supplier quotation inbox", exact: true });
    await expect(inbox.getByText(/Request sent/)).toBeVisible();
    await inbox.getByRole("link", { name: "Open quotation QUOTE-12D" }).click();
    await seller.getByRole("checkbox", { name: "I am reviewing this request." }).check();
    await seller.getByRole("button", { name: "Mark under review" }).click();
    await expect(seller.getByText("Under review", { exact: true })).toBeVisible();
    const sendQuote = async (price: string, button: string) => {
      await seller.getByLabel("Unit price (KES)", { exact: true }).fill(price);
      await seller.getByLabel("Delivery cost (KES)", { exact: true }).fill("5.00");
      await seller.getByRole("combobox", { name: "Reported availability", exact: true }).selectOption("in-stock");
      await seller.getByRole("textbox", { name: "Delivery or collection terms", exact: true }).fill("Synthetic private delivery notes for the thread.");
      await seller.getByRole("checkbox", { name: /I approve sharing these terms/ }).check();
      await seller.getByRole("button", { name: button, exact: true }).click();
      await expect(seller.getByText("Quoted", { exact: true })).toBeVisible();
    };
    await sendQuote("120.50", "Submit quotation");

    await buyer.reload();
    await expect(buyer.getByRole("region", { name: "Current supplier quotation" }).getByText(/KES\s*246\.00/)).toBeVisible();
    await buyer.getByText("Request a revision or make a counteroffer", { exact: true }).click();
    await buyer.getByLabel("Proposed unit price (KES)", { exact: true }).fill("110.00");
    await buyer.getByLabel("Requested changes", { exact: true }).fill("Synthetic counteroffer notes for the thread.");
    await buyer.getByRole("checkbox", { name: "I confirm these proposed changes." }).check();
    await buyer.getByRole("button", { name: "Send revision request", exact: true }).click();
    await expect(buyer.getByText("Revision requested", { exact: true }).first()).toBeVisible();
    await expect(buyer.getByRole("button", { name: "Accept this quotation" })).toHaveCount(0);
    await seller.reload();
    await expect(seller.getByText(/Proposed unit price KES\s*110\.00/)).toBeVisible();
    await sendQuote("110.00", "Submit quotation");

    await buyer.reload();
    await expect(buyer.getByRole("region", { name: "Current supplier quotation" }).getByText(/KES\s*225\.00/)).toBeVisible();
    await buyer.getByRole("checkbox", { name: /I agree to this revision/ }).check();
    await buyer.getByRole("button", { name: "Accept this quotation" }).click();
    const accepted = buyer.getByRole("region", { name: "Accepted commercial terms" });
    await expect(accepted.getByText(/KES\s*225\.00/)).toBeVisible();
    await expect(buyer.getByRole("button", { name: "Accept this quotation" })).toHaveCount(0);
    await expect(buyer.getByText("View revision 4 terms", { exact: true })).toBeVisible();
    await buyer.setViewportSize({ width: 320, height: 800 });
    await buyer.emulateMedia({ colorScheme: "dark" });
    expect(await buyer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(await buyer.getByRole("heading", { name: "Marketplace quotations" }).evaluate(el => getComputedStyle(el).fontFamily)).toMatch(/Nunito/i);

    await buyer.evaluate(() => { window.print = () => { document.documentElement.dataset.printInvoked = "true"; }; });
    await buyer.getByRole("button", { name: "Print or save quotation as PDF" }).click();
    await expect(buyer.locator("html")).toHaveAttribute("data-print-invoked", "true");
    await buyer.emulateMedia({ media: "print" });
    const printable = buyer.getByRole("article", { name: "PartLink AI accepted marketplace quotation" });
    await expect(printable).toBeVisible();
    await expect(printable.getByText("QUOTE-12D", { exact: true })).toBeVisible();
    await expect(printable.getByText(/KES\s*225\.00/)).toBeVisible();
    await expect(printable.getByText(/private requirements|private delivery notes|counteroffer notes|internal costs/i)).toHaveCount(0);
    expect(await buyer.locator("body > :visible").evaluateAll(nodes => nodes.map(node => node.className))).toEqual(["printable-quote"]);
    if (browserName === "chromium") await buyer.pdf({ path: info.outputPath("accepted-marketplace-quotation.pdf"), preferCSSPageSize: true });
    await buyer.emulateMedia({ media: "screen" });
    await buyer.getByRole("link", { name: "Open accepted costs in RepairIQ" }).click();
    await expect(buyer.getByLabel("Component cost per unit", { exact: true })).toHaveValue("110.00");
    await expect(buyer.getByLabel("Transport expenses", { exact: true })).toHaveValue("5.00");

    await buyer.goto(requestUrl);
    await buyer.getByRole("checkbox", { name: /I confirm the accepted terms/ }).check();
    await buyer.getByRole("button", { name: "Place order and reserve stock" }).click();
    await expect(buyer.getByRole("region", { name: "QUOTE-12D", exact: true }).getByText("Pending supplier confirmation", { exact: true })).toBeVisible();
    const orderUrl = buyer.url();
    await other.goto(orderUrl);
    await expect(other.getByText("Pending supplier confirmation", { exact: true })).toHaveCount(0);
    await seller.goto(inventoryLink);
    await expect(seller.getByText(/Physical stock 11 · Reserved 2 · Available to order 9/)).toBeVisible();
    await seller.goto("/account/orders");
    await seller.getByRole("region", { name: "Supplier orders" }).getByRole("link", { name: "Open order QUOTE-12D" }).click();
    const update = async (page: Page, label: string, confirmation = "I confirm this order update.") => {
      await page.getByText(label, { exact: true }).and(page.locator("summary")).click();
      await page.getByRole("checkbox", { name: confirmation }).check();
      await page.getByRole("button", { name: label, exact: true }).click();
    };
    await update(seller, "Confirm order");
    await expect(seller.getByRole("region", { name: "QUOTE-12D", exact: true }).getByText("Confirmed", { exact: true })).toBeVisible();
    await update(seller, "Start preparing");
    await expect(seller.getByRole("region", { name: "QUOTE-12D", exact: true }).getByText("Preparing", { exact: true })).toBeVisible();
    await update(seller, "Record dispatch");
    await expect(seller.getByRole("region", { name: "QUOTE-12D", exact: true }).getByText("Dispatched", { exact: true })).toBeVisible();
    await buyer.reload();
    await update(buyer, "Confirm receipt", "I have received the parts.");
    await expect(buyer.getByRole("region", { name: "QUOTE-12D", exact: true }).getByText("Receipt confirmed", { exact: true })).toBeVisible();
    await update(buyer, "Complete order");
    await expect(buyer.getByRole("region", { name: "QUOTE-12D", exact: true }).getByText("Completed", { exact: true })).toBeVisible();
    await buyer.emulateMedia({ media: "print" });
    const summary = buyer.getByRole("article", { name: "PartLink AI order summary" });
    await expect(summary).toBeVisible();
    await expect(summary.getByText(/KES\s*225\.00/)).toBeVisible();
    await expect(summary.getByText(/private|internal|@example/i)).toHaveCount(0);
    expect(await buyer.locator("body > :visible").evaluateAll(nodes => nodes.map(node => node.className))).toEqual(["printable-quote"]);
    if (browserName === "chromium") await buyer.pdf({ path: info.outputPath("order-summary.pdf"), preferCSSPageSize: true });
    await buyer.emulateMedia({ media: "screen" });
    await seller.goto(inventoryLink);
    await expect(seller.getByRole("spinbutton", { name: "Stock quantity" })).toHaveValue("9");
    await expect(seller.getByText(/Physical stock 9 · Reserved 0 · Available to order 9 · Fulfilled 2/)).toBeVisible();
    await seller.getByRole("combobox", { name: "Visibility", exact: true }).selectOption("private");
    await seller.getByRole("checkbox", { name: "I reviewed the part identity and specifications." }).check();
    await seller.getByRole("button", { name: "Save inventory", exact: true }).click();
    await expect(seller.getByText("Inventory saved.", { exact: true })).toBeVisible();
    await buyer.goto(requestUrl);
    await expect(buyer.getByRole("region", { name: "Accepted commercial terms" })).toBeVisible();
    await buyer.goto("/account/quotations");
    const comparison = buyer.getByRole("region", { name: "Compare supplier responses" });
    await expect(comparison.getByText(/Total KES\s*225\.00/)).toBeVisible();
    await expect(comparison.getByText(/private delivery notes/)).toHaveCount(0);
  } finally {
    await Promise.all([sellerContext.close(), otherContext.close()]);
  }
});
