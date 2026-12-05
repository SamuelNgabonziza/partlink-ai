import { mkdir, writeFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { newRepair } from "../../src/workflow/repair-draft";
import { catalogue } from "../../src/workflow/demo-catalogue";
import { emptyWorkspace, workspaceKey } from "../../src/workflow/storage";

test.use({ trace: "off" });
const hostedRun = process.env.PARTLINK_HOSTED_SYNC_RUN;
test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1" && !hostedRun, "Requires a workspace verification runner");

async function login(page: Page, email: string) {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel(/^Password$/).fill(hostedRun ? process.env.PARTLINK_SYNTHETIC_PASSWORD! : "Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
}

async function workspace(page: Page, view: "history" | "settings") {
  await page.goto("/account/workspace#" + view);
  await expect(page.getByRole("button", { name: view === "settings" ? "Review local records" : "Refresh cloud history" })).toBeEnabled();
  if (view === "history") await page.getByRole("button", { name: "Refresh cloud history" }).click();
}

test("consented import, offline edit, conflict, cross-device history, account switch and deletion", async ({ page, context, browser, browserName }) => {
  test.setTimeout(150_000);
  const prefix = hostedRun ? "partlink-5d1-" + hostedRun : "sync-" + browserName;
  const domain = hostedRun ? "@example.com" : "@example.invalid";
  const account = prefix + "-a" + domain;
  const otherAccount = prefix + "-b" + domain;
  const artifacts = hostedRun ? "artifacts/phase5d-verification/" + hostedRun + "/" : "artifacts/phase5d/";
  await mkdir(artifacts, { recursive: true });
  const metrics: Promise<{ method: string; status: number; sent: number; received: number }>[] = [];
  const posts: string[] = [];
  let ocr = 0;
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/ocr/")) ocr++;
    if (request.url().endsWith("/api/account/sync") && request.method() === "POST") posts.push(request.method());
  });
  page.on("response", response => {
    if (new URL(response.url()).pathname !== "/api/account/sync") return;
    metrics.push((async () => ({ method: response.request().method(), status: response.status(),
      sent: response.request().postDataBuffer()?.length ?? 0, received: (await response.body()).length }))().catch(() =>
        ({ method: response.request().method(), status: response.status(), sent: 0, received: -1 })));
  });
  const modelId = "demo-arcfield-a14";
  const draft = { ...newRepair(), modelId, partId: "demo-k101", configuration: { layout: "us" }, quantity: "2",
    quote: { unitCost: "1000", transport: "100", additional: "50", labourCost: "200", partsCharge: "3000", labourCharge: "500" } };
  const guest = { ...emptyWorkspace, preferences: { ...emptyWorkspace.preferences, remember: true },
    recent: [modelId], jobs: [{ id: "synthetic-repair", revision: catalogue.revisionId, savedAt: "2026-11-29T09:00:00.000Z", draft }] };
  await page.goto("/");
  await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [workspaceKey, JSON.stringify(guest)]);
  await login(page, account);
  await page.getByRole("link", { name: "Open account workspace" }).click();
  await page.getByRole("link", { name: "Sync settings" }).click();
  const review = page.getByRole("button", { name: "Review local records" });
  await review.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(account);
  await expect(dialog.getByRole("button", { name: /Import selected/ })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(review).toBeFocused();
  expect(posts).toHaveLength(0);
  await page.getByLabel("Resume pending changes automatically on this device").check();
  await review.click();
  const future = dialog.getByLabel("Resume future queued changes automatically on this device");
  await expect(future).toBeChecked();
  await future.uncheck();
  await dialog.getByLabel(/Arcfield A14 repair/).check();
  await dialog.getByLabel(/Arcfield A14 device/).check();
  await page.screenshot({ path: artifacts + browserName + "-import.png" });
  await dialog.getByRole("button", { name: /Import selected records \(2\)/ }).click();
  await expect(page.getByText("No pending changes", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.getByText(/3,500 estimated quote/)).toBeVisible();
  expect(posts).toHaveLength(2);
  expect(await page.evaluate(key => localStorage.getItem(key), workspaceKey)).toBe(JSON.stringify(guest));
  await page.emulateMedia({ colorScheme: browserName === "webkit" ? "dark" : "light" });
  const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(audit.violations.map(item => item.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: artifacts + browserName + "-history.png", fullPage: true });
  await page.getByRole("button", { name: "Open job" }).click();
  await expect(page.getByLabel("Customer charge for parts")).toHaveValue("3000");

  const second = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
  try {
    const device = await second.newPage();
    await login(device, account);
    await workspace(device, "history");
    await device.getByRole("button", { name: "Open job" }).click();
    await device.getByLabel("Customer charge for parts").fill("4000");
    await device.getByRole("button", { name: "Save repair to account" }).click();
    await expect(device.getByText("Saved to cloud.", { exact: true })).toBeVisible();

    await context.setOffline(true);
    await page.getByLabel("Customer charge for parts").fill("5000");
    await page.getByRole("button", { name: "Save repair to account" }).click();
    await expect(page.getByText("1 pending change", { exact: true })).toBeVisible();
    await context.setOffline(false);
    await workspace(page, "settings");
    await expect(page.getByText("1 pending change", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Retry pending changes" }).click();
    await expect(page.getByText("Conflict requires attention")).toBeVisible();
    await page.getByRole("button", { name: "Use cloud version" }).click();
    await page.getByRole("button", { name: "History", exact: true }).click();
    await expect(page.getByText(/4,500 estimated quote/)).toBeVisible();

    await page.getByRole("button", { name: "Open job" }).click();
    await page.getByLabel("Customer charge for parts").fill("6000");
    await page.route("**/api/account/sync", route => route.request().method() === "POST" ? route.abort() : route.continue());
    await page.getByRole("button", { name: "Save repair to account" }).click();
    await expect(page.getByText(/Synchronization failed. Changes are queued/)).toBeVisible();
    await page.unroute("**/api/account/sync");
    const accountTab = await context.newPage();
    await accountTab.goto("/account");
  await accountTab.getByLabel(/^Account menu for /).click();
    await accountTab.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByText(/Your account session changed/)).toBeVisible();
    await login(accountTab, otherAccount);
    await workspace(accountTab, "history");
    await expect(accountTab.getByText("No repairs saved to this account yet.")).toBeVisible();
    await expect(accountTab.getByText("No pending changes", { exact: true })).toBeVisible();
    const denied = await accountTab.request.get("/api/account/sync", { headers: { "X-PartLink-Account": "10000000-0000-0000-0000-000000000001" } });
    expect(denied.status()).toBe(401);
    await accountTab.getByLabel(/^Account menu for /).click();
    await accountTab.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(accountTab).toHaveURL(/state=signed-out$/);
    await login(page, account);
    await workspace(page, "settings");
    await page.getByRole("button", { name: "Retry pending changes" }).click();
    await expect(page.getByText("Saved to cloud.", { exact: true })).toBeVisible();
    await workspace(device, "history");
    await expect(device.getByText(/6,500 estimated quote/)).toBeVisible();
    await page.getByRole("button", { name: "History", exact: true }).click();
    await page.getByRole("button", { name: "Delete cloud repair" }).click();
    await dialog.getByRole("button", { name: "Delete cloud record" }).click();
    await expect(page.getByText("Cloud record deleted.", { exact: true })).toBeVisible();
    await workspace(device, "history");
    await expect(device.getByText("No repairs saved to this account yet.")).toBeVisible();
    expect(await page.evaluate(key => localStorage.getItem(key), workspaceKey)).toBe(JSON.stringify(guest));
    expect(ocr).toBe(0);
    const mode = hostedRun ? "loopback app with hosted development Supabase" : "loopback simulated Supabase";
    await writeFile(artifacts + browserName + "-sync-requests.json", JSON.stringify({ mode, ocr, responses: await Promise.all(metrics) }, null, 2));
  } finally { await second.close(); }
});

test("signed-in navigation, saved device and completed repair survive a new browser context", async ({ page, browser, browserName }) => {
  test.skip(Boolean(hostedRun), "Uses the isolated test account");
  const email = "sync-" + browserName + "-b@example.invalid";
  await login(page, email);
  const menu = page.getByLabel("Account menu for Synthetic Workspace B");
  await page.goto("/about");
  await expect(menu).toBeVisible();
  await expect(page.getByRole("link", { name: /Sign in|Create an account/ })).toHaveCount(0);
  await page.reload();
  await expect(menu).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await menu.click();
  const productMenu = await page.locator(".profile-popover").boundingBox();
  expect(productMenu && productMenu.x >= 0 && productMenu.x + productMenu.width <= 390).toBeTruthy();
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page.getByLabel("Display name")).toHaveValue("Synthetic Workspace B");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  for (const route of ["/", "/auth/sign-in", "/auth/sign-up"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/account\/workspace$/);
    await expect(menu).toBeVisible();
  }
  await menu.click();
  await expect(page.locator(".profile-popover").getByText("Technician", { exact: true })).toBeVisible();
  const bounds = await page.locator(".profile-popover").boundingBox();
  expect(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390).toBeTruthy();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Workspace settings" })).toBeVisible();
  await menu.click();
  await page.getByRole("link", { name: "Workspace", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Repair workspace" })).toBeVisible();
  await menu.click();
  await page.getByRole("link", { name: "Guest workspace", exact: true }).click();
  await expect(page).toHaveURL(/\/guest$/);
  await expect(page.locator(".breadcrumb")).toContainText("Guest workspace");
  await menu.click();
  await page.getByRole("link", { name: "Workspace", exact: true }).click();
  await expect(page.locator(".breadcrumb")).toContainText("Technician workspace");
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/account/workspace#repair/identify");
  await page.getByLabel("Model, part number or request").fill("Touchpad for Arcfield A14, AX-T14-201");
  await page.getByRole("button", { name: "Find matches" }).click();
  await page.getByRole("button", { name: /Confirm Arcfield A14/i }).click();
  const save = page.getByRole("button", { name: "Save device to account" });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText("Device saved to your account. Find it in History.")).toBeVisible();
  await page.getByLabel("Touchpad connector").selectOption("wide");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Fits the selected configuration", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continue to supplier enquiry" }).click();
  await page.getByRole("button", { name: "Continue to quotation" }).click();
  await page.getByLabel("Component cost per unit").fill("85000");
  await page.getByLabel("Customer charge for parts").fill("120000");
  await page.getByRole("button", { name: "Calculate quotation" }).click();
  await page.getByRole("button", { name: "Save repair to account" }).click();
  await expect(page.getByText("Saved to cloud.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "View History", exact: true }).click();
  const saved = page.locator("section").filter({ has: page.getByRole("heading", { name: "Saved devices", exact: true }) });
  await expect(saved).toContainText("Arcfield A14");
  await page.reload();
  await expect(saved).toContainText("Saved to cloud");

  await menu.click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/state=signed-out$/);
  const fresh = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
  try {
    const reopened = await fresh.newPage();
    await login(reopened, email);
    await workspace(reopened, "history");
    const device = reopened.locator("section").filter({ has: reopened.getByRole("heading", { name: "Saved devices", exact: true }) });
    await expect(device).toContainText("Arcfield A14");
    await expect(device).toContainText("Saved to cloud");
    await expect(reopened.getByText(/120,000 estimated quote/)).toBeVisible();
    await mkdir("artifacts/phase7c", { recursive: true });
    await reopened.screenshot({ path: "artifacts/phase7c/after-desktop-account-history.png", fullPage: true });
  } finally {
    await fresh.close();
  }
});

test("a server-side recovery callback suspends the previously signed-in workspace in another tab", async ({ page, context, browserName }) => {
  test.skip(Boolean(hostedRun), "Uses a fixture-issued recovery code");
  await login(page, "sync-" + browserName + "-a@example.invalid");
  await workspace(page, "settings");
  const recovery = await context.newPage();
  await recovery.goto("/auth/forgot");
  await recovery.getByLabel("Email address").fill("recover@example.invalid");
  await recovery.locator("form").getByRole("button").click();
  await expect(recovery).toHaveURL(/\/auth\/verify/);
  await recovery.goto("/auth/callback?code=synthetic-pkce-code");
  await expect(recovery).toHaveURL(/\/(account|auth\/reset)$/);
  await expect(page.getByText(/Your account session changed/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Review local records" })).toHaveCount(0);
});
