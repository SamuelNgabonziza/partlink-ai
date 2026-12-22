import { expect, test } from "@playwright/test";

test("technical evidence opens inline when a user asks about their selected part", async ({ page }, info) => {
  test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1" || process.env.PARTLINK_BROWSER_CUSTOMER_DATA === "1",
    "Uses the isolated synthetic technical catalogue");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/assistant");
  const composer = page.getByRole("textbox", { name: "Message PartLink AI" });
  async function ask(message: string) {
    await composer.fill(message);
    await page.getByRole("button", { name: "Send message" }).click();
  }
  await ask("Arcfield A14 AX-T14-201");
  await page.getByRole("button", { name: "Confirm Arcfield A14", exact: true }).click();
  await page.getByRole("button", { name: "Check AX-T14-201", exact: true }).click();
  const reply = page.getByRole("article", { name: "PartLink AI response" });
  await expect(reply.getByText("Conditional compatibility", { exact: true })).toBeVisible();
  await expect(reply.locator("details").filter({ hasText: "Review evidence" })).toHaveJSProperty("open", false);
  await ask("What evidence supports that?");
  await expect(reply.locator("details").filter({ hasText: "Review evidence" })).toHaveJSProperty("open", true);
  await expect(reply.getByText("Conditional compatibility", { exact: true })).toBeVisible();
  await expect(reply.getByText(/Synthetic evidence/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const newChat = await page.getByRole("button", { name: "New chat", exact: true }).boundingBox();
  const timeline = await page.getByLabel("Conversation", { exact: true }).boundingBox();
  expect(newChat!.y + newChat!.height).toBeLessThanOrEqual(timeline!.y);
  await page.screenshot({ path: info.outputPath("evidence-follow-up-mobile.png") });
});

test("a greeting stays conversational, and a failed request preserves the draft for retry", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/assistant");
  const composer = page.getByRole("textbox", { name: "Message PartLink AI" });
  const send = page.getByRole("button", { name: "Send message" });
  await page.route("**/api/assistant", route => route.abort("failed"), { times: 1 });
  await composer.fill("hey");
  await send.click();
  await expect(page.getByText(/Could not reach PartLink AI/)).toBeVisible();
  await expect(composer).toHaveValue("hey");
  await send.click();
  await expect(page.getByRole("article", { name: "PartLink AI response" }).getByText(/Hi! I can help you/)).toBeVisible();
  await expect(composer).toHaveValue("");
});
