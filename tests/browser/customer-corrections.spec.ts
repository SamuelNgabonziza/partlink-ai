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
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.goto("/auth/sign-in?next=%2Fassistant");
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(page.getByRole("heading", { name: "PartLink AI" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Application navigation" }).getByRole("link", { name: "PartLink AI" })).toHaveAttribute("aria-current", "page");
  const history = page.getByRole("button", { name: "Conversation history", exact: true });
  await expect(history).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("complementary", { name: "Conversation history" })).toBeVisible();
  const composer = page.getByRole("textbox", { name: "Message PartLink AI" });
  await expect(composer).toHaveAttribute("placeholder", "Ask PartLink anything...");
  await expect(page.getByText("Share public information only.")).toBeVisible();
  await expect(page.getByText("Hi Synthetic profile. How can I help you today?")).toBeVisible();
  await page.route("**/api/assistant", async route => {
    const question = route.request().postDataJSON().message as string;
    const summary = question.startsWith("I need") ?
      "I checked the PartLink marketplace. There are no published multimeters available right now within your budget. I can help you decide which specifications to look for or refine your search." :
      "For electronics practical work, look for DC voltage, resistance, continuity and diode testing. Choose a meter appropriate for the circuits you intend to measure.";
    await route.fulfill({ json: { result: { label: "Local guidance", mode: "local", task: "understand", usedTools: [], summary,
      marketplace: { filters: { q: "digital multimeter" }, offers: [], highlights: [], comparison: false },
      actions: question.startsWith("I need") ? [] : [{ kind: "sourcing", label: "Browse marketplace", href: "/supplier-offers", confirmation: false }],
    } } });
  });
  await composer.fill("I need a digital multimeter. My budget is UGX 150,000.");
  await composer.press("Enter");
  await expect(page.getByText(/There are no published multimeters/)).toBeVisible();
  await composer.fill("What specifications should I look for?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/For electronics practical work/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Browse marketplace", exact: true })).toHaveAttribute("href", "/supplier-offers");
  await page.getByLabel(/^Manage I need a digital multimeter/).click();
  page.once("dialog", dialog => dialog.accept("Finding a multimeter"));
  await page.getByRole("button", { name: /^Rename I need a digital multimeter/ }).click();
  const saved = page.getByRole("button", { name: "Finding a multimeter", exact: true });
  await expect(saved).toHaveAttribute("aria-current", "true");
  const sizes = await page.evaluate(() => {
    const width = (selector: string) => Math.round(document.querySelector(selector)!.getBoundingClientRect().width);
    const height = (selector: string) => Math.round(document.querySelector(selector)!.getBoundingClientRect().height);
    return { navigation: width(".application-sidebar"), history: width("aside.chat-history"), header: height(".chat-header"), composer: height(".chat-input-row") };
  });
  expect(sizes).toEqual({ navigation: 284, history: 304, header: 88, composer: 80 });
  await page.screenshot({ path: info.outputPath("partlink-ai-desktop.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Close conversation history" }).click();
  await expect(history).toHaveAttribute("aria-expanded", "false");
  await history.click();
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(page.getByText(/For electronics practical work/)).toHaveCount(0);
  await saved.click();
  await expect(page.getByText(/For electronics practical work/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Browse marketplace", exact: true })).toHaveAttribute("href", "/supplier-offers");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(history).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("Share public information only.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("partlink-ai-android.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Toggle light and dark appearance" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
  await page.mouse.move(0, 85);
  await page.screenshot({ path: info.outputPath("partlink-ai-android-dark.png"), animations: "disabled" });
  await history.click();
  await expect(page.getByRole("dialog", { name: "Conversation history" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(history).toHaveAttribute("aria-expanded", "false");
  await history.click();
  await page.getByLabel("Manage Finding a multimeter").click();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Delete Finding a multimeter" }).click();
  await expect(saved).toHaveCount(0);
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
  await expect(page.getByLabel("Conversation", { exact: true }).getByText("My laptop keyboard is not responding.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add attachment" }).click();
  await expect(page.getByRole("button", { name: "Select label image" })).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveAttribute("accept", "image/png,image/jpeg,image/webp");
  await page.getByRole("button", { name: "Add attachment" }).click();
  await page.screenshot({ path: info.outputPath("partlink-chat-mobile.png") });
  await page.getByRole("button", { name: "New chat" }).click();
  await page.getByRole("button", { name: "Conversation history", exact: true }).click();
  await page.getByRole("button", { name: "My laptop keyboard is not responding.", exact: true }).click();
  await expect(page.getByText(/reconnect it directly/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
