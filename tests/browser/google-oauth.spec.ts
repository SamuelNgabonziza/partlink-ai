import { expect, test } from "@playwright/test";

test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1" || process.env.PARTLINK_GOOGLE_SIGN_IN_ENABLED !== "1",
  "Requires the enabled Google entry point and isolated loopback Auth stub");

test("Google sign-in exchanges an actual PKCE challenge in the loopback fixture", async ({ page, context }) => {
  await page.goto("/auth/sign-in");
  const authorized = page.waitForRequest(request => new URL(request.url()).pathname === "/auth/v1/authorize");
  await page.getByRole("button", { name: "Sign in with Google", exact: true }).click();
  await expect(page).toHaveURL(/\/onboarding\?next=%2Fhome$/);
  await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
  const request = new URL((await authorized).url());
  expect(request.hostname).toBe("127.0.0.1");
  expect(request.searchParams.get("provider")).toBe("google");
  expect(request.searchParams.get("redirect_to")).toBe("http://127.0.0.1:3100/auth/callback/google");
  expect(request.searchParams.get("code_challenge_method")?.toLowerCase()).toBe("s256");
  const cookies = await context.cookies();
  expect(cookies.some(cookie => /^partlink-auth(?:\.\d+)?$/.test(cookie.name) && cookie.httpOnly && cookie.sameSite === "Lax")).toBe(true);
  expect(cookies.some(cookie => cookie.name === "partlink-google-flow")).toBe(false);
  await page.getByLabel("Display name").fill("Isolated Google profile");
  await page.getByLabel("Account type").selectOption("consumer");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page).toHaveURL(/\/home\?status=profile-saved$/);
  await expect(page.getByText("Profile saved.", { exact: true })).toBeVisible();
  await page.locator(".application-topbar").getByLabel(/^Account menu for /).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in\?state=signed-out$/);
  await page.getByRole("button", { name: "Sign in with Google", exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto("/account");
  await expect(page.getByLabel("Display name")).toHaveValue("Isolated Google profile");
});

test("Google cancellation and unsolicited callbacks preserve email and guest options", async ({ page }) => {
  await page.route(url => url.pathname === "/auth/v1/authorize", async route => {
    const destination = new URL("http://127.0.0.1:3100/auth/callback/google");
    destination.searchParams.set("error", "access_denied");
    destination.searchParams.set("error_description", "synthetic-provider-detail");
    destination.searchParams.set("next", "https://example.invalid");
    await route.fulfill({ status: 302, headers: { Location: destination.href } });
  });
  await page.goto("/auth/sign-in");
  await page.getByRole("button", { name: "Sign in with Google", exact: true }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in\?state=google-incomplete$/);
  await expect(page.getByRole("status")).toContainText("Google Sign-In did not finish");
  await expect(page.getByText("synthetic-provider-detail")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await page.goto("/auth/callback/google?code=untrusted-code&next=https://example.invalid");
  await expect(page).toHaveURL(/\/auth\/sign-in\?state=google-incomplete$/);
  await page.getByRole("link", { name: "Continue to workspace" }).click();
  await expect(page.getByRole("heading", { name: "Repair workspace" })).toBeVisible();
});
