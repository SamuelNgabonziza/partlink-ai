import { defineConfig, devices } from "@playwright/test";

const webkit = process.env.PARTLINK_TEST_WEBKIT === "1";

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 8_000 },
  use: { ...(webkit ? { ...devices["iPhone 13"], browserName: "webkit" as const } : { channel: "chrome" as const }),
    baseURL: "http://127.0.0.1:3100", trace: "retain-on-failure", actionTimeout: 10_000 },
});
