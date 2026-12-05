import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { openDisclosure } from "./disclosures";

test("the guest assistant takes a repair from identification through reviewed fit and costs", async ({ page }) => {
  await mkdir("artifacts/phase9d", { recursive: true });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Workspace navigation" }).getByRole("link", { name: "Assistant", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Repair assistant", exact: true })).toBeVisible();
  await page.getByLabel("Repair problem or part number").fill("The touchpad on my Arcfield A14 stopped clicking");
  await page.getByRole("button", { name: "Get guidance" }).click();
  await expect(page.getByText("Local guidance", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Confirm Arcfield A14" }).click();
  await page.getByRole("button", { name: "Check AX-T14-201", exact: true }).click();
  await expect(page.getByText("Conditional compatibility", { exact: true })).toBeVisible();
  const question = page.getByRole("region", { name: "Configuration question" });
  await expect(question).toBeVisible();
  await page.screenshot({ path: "artifacts/phase9d/assistant-desktop.png", fullPage: true, animations: "disabled" });
  await question.getByRole("button", { name: "narrow", exact: true }).click();
  await expect(page.getByText("Documented mismatch", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Find alternatives", exact: true }).click();
  await page.getByRole("button", { name: "Check AX-T14-202", exact: true }).click();
  await expect(page.getByText("Documented compatible", { exact: true })).toBeVisible();
  await openDisclosure(page, "Review evidence");
  await expect(page.getByText(/Synthetic evidence/, { exact: false })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "artifacts/phase9d/assistant-mobile.png", fullPage: true, animations: "disabled" });
  await openDisclosure(page, "Enter repair costs");
  await page.getByLabel("Quantity", { exact: true }).fill("2");
  await page.getByLabel("Part cost per unit").fill("85000");
  await page.getByLabel("Delivery cost").fill("5000");
  await page.getByRole("button", { name: "Calculate estimate" }).click();
  await expect(page.getByText("UGX 175,000", { exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByLabel("Repair problem or part number")).toBeEmpty();
});

test("the transport rejects untrusted requests and binds private actions to the verified session", async ({ page, baseURL }) => {
  const endpoint = "/api/assistant";
  const headers = { origin: new URL(baseURL!).origin };
  const post = (data: Record<string, unknown>, extra: Record<string, string> = {}) =>
    page.request.post(endpoint, { headers: { ...headers, ...extra }, data });
  const message = "Compare offer options";
  const unrelatedId = "9a2153d6-f3b7-4c19-8bf0-602683b18cf5";
  expect((await post({ message }, { origin: "https://invalid.example" })).status()).toBe(403);
  expect((await post({ message: "x".repeat(13_000) })).status()).toBe(413);
  expect((await post({ message, action: "save" })).status()).toBe(422);
  expect((await post({ message, configuration: Object.fromEntries(Array.from({ length: 19 }, (_, i) => ["field" + i, "synthetic"])) })).status()).toBe(422);
  expect((await post({ message }, { "x-partlink-account": unrelatedId })).status()).toBe(401);
  const guest = await post({ message, task: "offers", requestId: unrelatedId });
  expect(guest.status()).toBe(200);
  expect(guest.headers()["cache-control"]).toBe("private, no-store");
  expect((await guest.json()).result.offers.access).toBe("guest");

  await page.goto("/auth/sign-in");
  await page.getByLabel("Email address").fill("technician@example.invalid");
  await page.getByLabel(/^Password$/).fill("Synthetic-password-5c");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  await page.goto("/assistant");
  await page.getByLabel("Repair problem or part number").fill("Arcfield A14 touchpad");
  const outgoing = page.waitForRequest(request => new URL(request.url()).pathname === endpoint);
  await page.getByRole("button", { name: "Get guidance" }).click();
  const account = (await outgoing).headers()["x-partlink-account"];
  expect(account).toBeTruthy();
  if (!account) throw new Error("The assistant did not bind the verified account.");
  await expect(page.getByRole("button", { name: "Confirm Arcfield A14" })).toBeVisible();
  expect((await post({ message }, { "x-partlink-account": unrelatedId })).status()).toBe(401);
  const inaccessible = await post({ message: "Check fit", privatePartId: unrelatedId, task: "compatibility" }, { "x-partlink-account": account });
  expect(inaccessible.status()).toBe(200);
  const unavailable = (await inaccessible.json()).result.compatibility;
  expect(unavailable).toMatchObject({ provenance: "unavailable", evidence: [] });
  expect(unavailable.part).toBeUndefined();
});

test("the assistant endpoint returns a bounded retry for excess guest requests", async ({ request, baseURL }) => {
  const options = { headers: { origin: new URL(baseURL!).origin }, data: { message: "Find Arcfield A14" } };
  let response;
  for (let i = 0; i <= 24; i++) {
    response = await request.post("/api/assistant", options);
    if (response.status() === 429) break;
    expect(response.status()).toBe(200);
    await response.dispose();
  }
  expect(response?.status()).toBe(429);
  const seconds = Number(response?.headers()["retry-after"]);
  expect(seconds).toBeGreaterThan(0);
  expect(seconds).toBeLessThanOrEqual(60);
});
