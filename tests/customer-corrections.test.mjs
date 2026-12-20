import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationDestination, dashboardPath } from "../src/auth/destination.ts";
import { isMarketplaceQuestion } from "../src/assistant/marketplace-service.ts";

test("sign-in resumes approved paths and rejects untrusted redirect destinations", () => {
  for (const path of ["/assistant", "/account/orders", "/account/workspace#history"]) assert.equal(applicationDestination(path), path);
  for (const path of ["//example.invalid", "https://example.invalid", "/auth/sign-in", "/account/../api", "/assistant?next=https://example.invalid"]) {
    assert.equal(applicationDestination(path), dashboardPath);
  }
});

test("equipment-and-budget queries reach the marketplace instead of device identification", () => {
  assert.equal(isMarketplaceQuestion("Find a digital multimeter for up to UGX 150,000."), true);
  assert.equal(isMarketplaceQuestion("I need a digital multimeter. My budget is UGX 150,000."), true);
  assert.equal(isMarketplaceQuestion("How do I upload equipment listings?"), false);
});
