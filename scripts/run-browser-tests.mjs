import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(import.meta.url);
const port = 3100;
const server = spawn(process.execPath, [
  require.resolve("next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port),
], {
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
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
  const test = spawn(process.execPath, [require.resolve("@playwright/test/cli"), "test", ...process.argv.slice(2)], {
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
}
