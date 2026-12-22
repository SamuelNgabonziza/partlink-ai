import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { expectNunitoMatrix } from "./nunito";

test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1", "Requires the isolated loopback Auth stub");

const password = "Synthetic-password-5c";
const evidence = "artifacts/phase5c";

async function enterCredentials(page: Page, email: string, value = password) {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel(/^Password$/).fill(value);
}

async function signIn(page: Page, email: string) {
  await page.goto("/auth/sign-in");
  await enterCredentials(page, email);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("signed-out protected routes and unsafe callback destinations", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/auth\/sign-in\?state=required$/);
  await expect(page.getByRole("status")).toContainText("Sign in to access your account");
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/state=required$/);
  await page.goto("/auth/callback?code=invalid-code&next=https://example.invalid");
  await expect(page).toHaveURL(/\/auth\/verify\?state=invalid-link$/);
  await page.goto("/auth/confirm?type=invite&token_hash=synthetic-confirm-token");
  await expect(page).toHaveURL(/\/auth\/verify\?state=invalid-link$/);
  await page.goto("/account");
  const protectedResponse = await page.request.get("/account", { maxRedirects: 0 });
  expect(protectedResponse.headers()["cache-control"]).toContain("no-store");
});

test("registration, confirmation, and resend states", async ({ page, browserName }) => {
  await page.goto("/auth/sign-up");
  await enterCredentials(page, "new-" + browserName + "@example.invalid", "short");
  await page.getByLabel("Account type").selectOption("consumer");
  const passwordField = page.getByLabel(/^Password$/);
  await expect(passwordField).toHaveAttribute("minlength", "8");
  // Exercise server validation even when the browser would stop a short password.
  await page.locator("form").evaluate(form => { (form as HTMLFormElement).noValidate = true; });
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Use at least 8 characters");

  await page.goto("/auth/sign-up");
  await enterCredentials(page, "new-" + browserName + "@example.invalid");
  await page.getByLabel("Account type").selectOption("consumer");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  await page.getByLabel("Email address").fill("unknown@example.invalid");
  await page.getByRole("button", { name: "Resend confirmation" }).click();
  await expect(page.getByRole("status")).toContainText("If confirmation is needed");
  await page.goto("/auth/confirm?type=email&token_hash=synthetic-confirm-token");
  await expect(page.getByRole("heading", { name: "Confirm your email" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm email" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
});

for (const accountType of ["technician", "supplier"] as const) {
  test(`fresh ${accountType} onboarding preserves the selected experience`, async ({ page }) => {
    await page.goto("/auth/sign-up");
    await enterCredentials(page, `onboarding-${accountType}@example.invalid`);
    await page.getByLabel("Account type").selectOption(accountType);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();

    await page.goto("/auth/confirm?type=email&token_hash=synthetic-confirm-token");
    await page.getByRole("button", { name: "Confirm email" }).click();
    await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
    await expect(page.getByLabel("Account type")).toHaveValue(accountType);
    await page.getByLabel("Display name").fill(`Synthetic ${accountType}`);
    if (accountType === "supplier") {
      await page.getByLabel("Supplier component interest (optional)").selectOption("touchpad");
    }
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByRole("status")).toContainText("Profile saved");
    await expect(page).toHaveURL(/\/home(?:\?|$)/);
    await expect(page.getByRole("heading", { name: new RegExp("Synthetic " + accountType) })).toBeVisible();
    if (accountType === "supplier") await expect(page.getByRole("link", { name: "Manage inventory" })).toHaveCount(0);
    await page.goto("/account");
    await expect(page.getByLabel("Account type")).toHaveValue(accountType);
    await expect(page.getByLabel(/^Business name$/)).toHaveCount(0);
    if (accountType === "supplier") {
      await expect(page.getByLabel("Supplier component interest (optional)")).toHaveValue("touchpad");
      await expect(page.getByRole("link", { name: "Supplier business profile and verification" })).toBeVisible();
    }
  });
}

test("verified consumer onboarding, profile persistence and logout", async ({ page, browserName }) => {
  const signInResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/auth/sign-in" &&
    response.request().method() === "POST");
  await signIn(page, "consumer@example.invalid");
  await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
  await page.getByLabel("Display name").fill("Synthetic Customer");
  await page.getByLabel("Account type").selectOption("consumer");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toContainText("Profile saved");
  const headers = await (await signInResponse).headersArray();
  const securePolicy = headers.some(({ name, value }) => name.toLowerCase() === "set-cookie" &&
    /^partlink-auth(?:\.\d+)?=/.test(value) && /;\s*HttpOnly/i.test(value) && /;\s*SameSite=Lax/i.test(value));
  expect(securePolicy).toBe(true);
  await expect(page).toHaveURL(/\/home(?:\?|$)/);
  await expect(page.getByRole("heading", { name: /Synthetic Customer/ })).toBeVisible();
  await page.goto("/account");
  await expect(page.getByLabel("Display name")).toHaveValue("Synthetic Customer");
  await page.getByLabel("Display name").fill("Updated Customer");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toContainText("Profile saved");
  await page.goto("/account");
  await expect(page.getByLabel("Display name")).toHaveValue("Updated Customer");
  await page.goto("/auth/sign-up");
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("heading", { name: /Updated Customer/ })).toBeVisible();
  await expect(page.getByLabel("Account menu for Updated Customer")).toBeVisible();
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: evidence + "/account-" + browserName + ".png", fullPage: true });
  await page.getByLabel("Account menu for Updated Customer").click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("status")).toContainText("You’re signed out");
  await page.goto("/account");
  await expect(page).toHaveURL(/state=required$/);
});

test("invalid credentials and provider interruption show safe retry messages", async ({ page }) => {
  await page.goto("/auth/sign-in");
  await enterCredentials(page, "technician@example.invalid", "wrong");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("We couldn’t sign you in");
  await expect(page.locator("main").getByRole("alert")).toBeFocused();
  await expect(page.getByLabel("Email address")).toHaveValue("technician@example.invalid");
  await enterCredentials(page, "network@example.invalid");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("temporarily unavailable");
});

test("request password recovery and reset with a validated recovery session", async ({ page }) => {
  await page.goto("/auth/forgot");
  await page.getByLabel("Email address").fill("recover@example.invalid");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check for a reset link" })).toBeVisible();
  await page.goto("/auth/callback?code=synthetic-pkce-code&next=https://example.invalid");
  await expect(page).toHaveURL(/\/auth\/reset$/);
  await expectNunitoMatrix(page, "password reset");
  const value = "New-synthetic-password-5c";
  await page.getByLabel("New password", { exact: true }).fill(value);
  await page.getByLabel("Confirm password", { exact: true }).fill(value);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByRole("status")).toContainText("Password updated");
  await page.goto("/auth/reset");
  await expect(page).toHaveURL(/\/auth\/forgot$/);
  await page.goto("/auth/confirm?type=recovery&token_hash=synthetic-recovery-token");
  await page.getByRole("button", { name: "Continue to reset" }).click();
  await expect(page).toHaveURL(/\/auth\/reset$/);
});

test("supplier access follows database roles, including against crafted profile forms", async ({ page }) => {
  await signIn(page, "technician@example.invalid");
  await expect(page).toHaveURL(/\/home$/);
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Account settings" })).toBeVisible();
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Save profile" }) });
  await page.getByLabel("Account type").selectOption("supplier");
  await form.evaluate(element => {
    const field = document.createElement("input");
    field.type = "hidden";
    field.name = "trading_name";
    field.value = "Unauthorized Supplier";
    element.appendChild(field);
    const role = document.createElement("input");
    role.type = "hidden";
    role.name = "role";
    role.value = "supplier";
    element.appendChild(role);
  });
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Supplier profile access is unavailable");
  await page.reload();
  await expect(page.getByLabel("Account type")).toHaveValue("technician");
  await page.getByLabel("Account type").selectOption("supplier");
  await page.getByLabel("Supplier component interest (optional)").selectOption("keyboard");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page).toHaveURL(/\/home(?:\?|$)/);
  await expect(page.getByRole("navigation", { name: "Application navigation" }).getByRole("link", { name: /Supplier/ })).toHaveCount(0);
  await expect(page.getByLabel("Business name")).toHaveCount(0);

  await page.goto("/account/workspace");
  await expect(page.locator(".breadcrumb")).toContainText("Account workspace");
  const header = page.locator(".application-topbar");
  await header.getByLabel("Account menu for Test Technician").click();
  await expect(header.locator(".profile-popover").getByText("Supplier", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/state=signed-out$/);
  await signIn(page, "supplier@example.invalid");
  await expect(page).toHaveURL(/\/home$/);
  await page.goto("/account");
  await expect(page.getByLabel("Business name")).toHaveValue("Synthetic Supply");
  await page.getByLabel("Business name").fill("Updated Synthetic Supply");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toContainText("Profile saved");
  await page.goto("/account");
  await expect(page.getByLabel("Business name")).toHaveValue("Updated Synthetic Supply");
  await page.goto("/account/workspace");
  await expect(page.locator(".breadcrumb")).toContainText("Supplier workspace");
});

test("refresh rotates the session and expired sessions return to sign in", async ({ page, context }) => {
  await signIn(page, "renew@example.invalid");
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("heading", { name: /Refresh Account/ })).toBeVisible();
  await page.goto("/about");
  await expect(page.getByLabel("Account menu for Refresh Account")).toBeVisible();
  const current = (await context.cookies()).find(cookie => cookie.name.startsWith("partlink-auth"));
  expect(current?.value).toBeTruthy();
  await context.addCookies([{ name: current!.name, value: "invalid-session", url: "http://127.0.0.1:3100" }]);
  await page.reload();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  await page.goto("/account/workspace");
  await expect(page).toHaveURL(/state=expired$/);
});

test("guest access, keyboard navigation and light and dark layouts", async ({ page, browserName, isMobile }) => {
  const requests: string[] = [];
  page.on("request", request => requests.push(request.url()));
  await page.goto("/auth/sign-in");
  const skip = page.getByRole("link", { name: "Skip to content" });
  // Mobile WebKit's default keyboard settings omit links from the Tab sequence.
  if (isMobile) await skip.focus();
  else await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#auth-main")).toBeFocused();
  await mkdir(evidence, { recursive: true });
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 960 });
  await page.getByText("Appearance", { exact: true }).click();
  await page.getByRole("radio", { name: "Light" }).check();
  await page.getByText("Appearance", { exact: true }).click();
  await page.screenshot({ path: evidence + "/sign-in-" + browserName + "-light.png", fullPage: true });
  if (browserName === "chromium") {
    const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(audit.violations.map(violation => violation.id)).toEqual([]);
  }
  await page.goto("/auth/sign-up");
  if (!isMobile) await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("Appearance", { exact: true }).click();
  await page.getByRole("radio", { name: "Dark" }).check();
  await page.getByText("Appearance", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
  await page.screenshot({ path: evidence + "/registration-" + browserName + "-dark.png", fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Continue to workspace" }).click();
  await expect(page).toHaveURL(/\/guest$/);
  expect(requests.some(url => /\/ocr\/|\/auth\/v1\//.test(url))).toBe(false);
});

test("opted-in device history reopens for its owner and stays out of the next account", async ({ page }) => {
  await signIn(page, "technician@example.invalid");
  await expect(page).toHaveURL(/\/home$/);
  await page.goto("/assistant");
  const history = page.getByRole("complementary", { name: "Conversation history" });
  if (await page.getByRole("button", { name: "Conversation history", exact: true }).getAttribute("aria-expanded") !== "true") {
    await page.getByRole("button", { name: "Conversation history", exact: true }).click();
  }
  await history.getByLabel("Save chats on this device").check();
  await page.getByRole("textbox", { name: "Message PartLink AI" }).fill("What can you do?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(history.getByRole("button", { name: "What can you do?", exact: true })).toBeVisible();
  await page.reload();
  await history.getByRole("button", { name: "What can you do?", exact: true }).click();
  await expect(page.getByText(/Browse published supplier offers/)).toBeVisible();
  await page.getByLabel("Account menu for Test Technician").click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/state=signed-out$/);
  await signIn(page, "outsider@example.invalid");
  await expect(page).toHaveURL(/\/home$/);
  await page.goto("/assistant");
  await expect(history.getByRole("button", { name: "What can you do?", exact: true })).toHaveCount(0);
});
