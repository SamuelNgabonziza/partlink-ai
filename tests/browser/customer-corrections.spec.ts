import { expect, test } from "@playwright/test";

test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1", "Uses isolated loopback Auth and catalogue fixtures");

test("a new profile opens the workspace and an existing session resumes the requested page", async ({ page }, info) => {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill("consumer@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
  await page.getByLabel("Display name").fill("Synthetic profile");
  await page.getByLabel("Account type").selectOption("consumer");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { name: /Welcome|Good morning|Good afternoon|Good evening/ })).toBeVisible();
  await expect(page.getByText("Profile saved.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Search the marketplace" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Application navigation" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("partlink-home-desktop.png"), animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath("partlink-home-mobile.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Open application navigation" }).click();
  await expect(page.getByRole("dialog", { name: "Application navigation" }).getByRole("link", { name: "Marketplace" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/auth/sign-in?next=%2Fassistant");
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(page.getByRole("heading", { name: "PartLink AI" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Application navigation" }).getByRole("link", { name: "PartLink AI" })).toHaveAttribute("aria-current", "page");
  const history = page.getByRole("button", { name: "Conversation history" });
  await expect(history).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("complementary", { name: "Conversation history" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("partlink-ai-desktop.png"), animations: "disabled" });
});

test("mobile conversation keeps messages, resumes history, and offers a real attachment input", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/assistant");
  await page.getByRole("textbox", { name: "Message PartLink AI" }).fill("My laptop keyboard is not responding.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/built into the laptop, or is it an external USB keyboard/)).toBeVisible();
  await page.getByRole("textbox", { name: "Message PartLink AI" }).fill("USB.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/reconnect it directly/)).toBeVisible();
  await expect(page.getByText("My laptop keyboard is not responding.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add attachment" }).click();
  await expect(page.getByRole("button", { name: "Select label image" })).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveAttribute("accept", "image/png,image/jpeg,image/webp");
  await page.getByRole("button", { name: "Add attachment" }).click();
  await page.screenshot({ path: info.outputPath("partlink-chat-mobile.png") });
  await page.getByRole("button", { name: "New chat" }).click();
  await page.getByRole("button", { name: "Conversation history" }).click();
  await page.getByRole("button", { name: "My laptop keyboard is not responding.", exact: true }).click();
  await expect(page.getByText(/reconnect it directly/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
