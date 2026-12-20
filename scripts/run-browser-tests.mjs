import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

import { startAuthStub } from "../tests/fixtures/supabase-auth-stub.mjs";

const require = createRequire(import.meta.url);
const port = 3100;
const hostedWorkspace = process.argv[2] === "--hosted-workspace";
if (hostedWorkspace && (!/^[0-9a-f-]{36}$/.test(process.env.PARTLINK_HOSTED_SYNC_RUN ?? "") ||
    !process.env.PARTLINK_SYNTHETIC_PASSWORD ||
    process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://zfbetdpwvkszwslmcrgp.supabase.co" ||
    !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_"))) {
  throw new Error("Start hosted workspace tests with the masked workspace verification runner.");
}
// Refuse to run against another instance, which may have real Auth configuration.
const portCheck = createServer();
await new Promise((resolve, reject) => {
  portCheck.once("error", () => reject(new Error("Browser test port 3100 is already in use.")));
  portCheck.listen(port, "127.0.0.1", resolve);
});
await new Promise(resolve => portCheck.close(resolve));
const authStub = hostedWorkspace ? null : await startAuthStub();
const serverEnv = { ...process.env };
delete serverEnv.PARTLINK_SYNTHETIC_PASSWORD;
const server = spawn(process.execPath, [
  require.resolve("next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port),
], {
  env: {
    ...serverEnv,
    NEXT_TELEMETRY_DISABLED: "1",
    PARTLINK_LOCAL_ASSISTANT_FIXTURES: authStub && process.env.PARTLINK_BROWSER_CUSTOMER_DATA !== "1" ? "1" : "",
    PARTLINK_LOCAL_MARKETPLACE_MODEL: authStub && process.env.PARTLINK_BROWSER_MARKETPLACE_MODEL === "1" ? "1" : "",
    NEXT_PUBLIC_SUPABASE_URL: authStub ? "http://127.0.0.1:" + authStub.address().port : process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: authStub ? "sb_publishable_synthetic-test" : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    PARTLINK_AUTH_ORIGIN: "http://127.0.0.1:" + port,
  },
  stdio: "inherit",
  windowsHide: true,
});

// Own the actual Next process because the Windows shell-based Playwright wrapper
// can leave the port occupied when taskkill cannot stop the shell's descendants.
let serverStopped = false;
const closed = new Promise(resolve => {
  server.once("close", () => { serverStopped = true; resolve(); });
  server.once("error", () => { serverStopped = true; resolve(); });
});

try {
  const deadline = Date.now() + 45_000;
  let ready = false;
  while (!ready && !serverStopped && Date.now() < deadline) {
    try {
      const response = await fetch("http://127.0.0.1:" + port, { signal: AbortSignal.timeout(2_000) });
      await response.body?.cancel();
      ready = response.ok;
    } catch { /* The production server has not bound its port yet. */ }
    if (!ready) await delay(250);
  }
  if (!ready || serverStopped) throw new Error("The browser test server could not start. Build the app and check port 3100.");
  const args = hostedWorkspace ? ["tests/browser/sync.spec.ts", "--grep", "consented import"] : process.argv.slice(2);
  const test = spawn(process.execPath, [require.resolve("@playwright/test/cli"), "test", ...args], {
    env: { ...process.env, PARTLINK_AUTH_TEST_ACTIVE: hostedWorkspace ? "" : "1",
      PARTLINK_HOSTED_SYNC_RUN: hostedWorkspace ? process.env.PARTLINK_HOSTED_SYNC_RUN : "" },
    stdio: "inherit",
    windowsHide: true,
  });
  process.exitCode = await new Promise((resolve, reject) => {
    test.once("close", code => resolve(code ?? 1));
    test.once("error", reject);
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  if (!serverStopped) server.kill();
  await closed;
  if (authStub) await new Promise(resolve => authStub.close(resolve));
  await authStub?.closeSourcingDatabase?.();
}
