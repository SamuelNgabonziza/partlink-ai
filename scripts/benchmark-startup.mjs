import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
const port = 3110;
const origin = "http://127.0.0.1:" + port;
const label = process.argv[2] ?? "after";
const runs = Number(process.argv[3] ?? "5");
if (!/^[a-z0-9-]+$/.test(label) || !Number.isInteger(runs) || runs < 1 || runs > 20) {
  throw new Error("Supply an artifact label and a run count from 1 to 20.");
}
const target = "artifacts/phase4b";
await mkdir(target, { recursive: true });
const server = spawn(process.execPath, [
  require.resolve("next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port),
], { env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }, windowsHide: true, stdio: "inherit" });
const stopped = new Promise(resolve => { server.once("close", resolve); server.once("error", resolve); });
const samples = [];
let browser;
let browserVersion;

async function measure(path, cpuRate, index, profile = false) {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(40_000);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 100_000,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuRate });
    await cdp.send("Performance.enable");
    if (profile) {
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.start");
    }
    const ocrRequests = [];
    page.on("request", request => {
      const pathname = new URL(request.url()).pathname;
      if (pathname.startsWith("/ocr/")) ocrRequests.push(pathname);
    });
    await page.addInitScript(() => {
      const observed = { longTasks: [], shifts: [] };
      window.partlinkBenchmark = observed;
      const marks = [
        ["overview_input", () => document.querySelector("#overview-lookup:enabled")],
        ["overview_submit", () => document.querySelector('.search-submit:not([value="assistant"]):enabled')],
        ["identify_input", () => document.querySelector('input[name="catalogue-query"]:enabled')],
      ];
      new MutationObserver(() => {
        for (const [name, ready] of marks) if (!performance.getEntriesByName(name).length && ready()) performance.mark(name);
      }).observe(document, { childList: true, attributes: true, subtree: true, attributeFilter: ["disabled"] });
      document.addEventListener("submit", () => performance.mark("search_submit"), true);
      document.addEventListener("click", event => {
        if (event.target instanceof Element && event.target.closest(".new-job")) performance.mark("job_click");
      }, true);
      for (const [type, property] of [["longtask", "longTasks"], ["layout-shift", "shifts"]]) {
        if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
        new PerformanceObserver(list => {
          for (const item of list.getEntries()) observed[property].push(item.toJSON());
        }).observe({ type, buffered: true });
      }
    });

    const start = performance.now();
    await page.goto(origin, { waitUntil: path === "legacy" ? "load" : "commit", timeout: 60_000 });
    const commitOrLoadWallMs = performance.now() - start;
    const query = path === "legacy" ? page.getByLabel("Model, part number or request") : page.getByLabel("Search the repair catalogue");
    if (path === "legacy") await page.getByRole("button", { name: "New repair job" }).click();
    await query.waitFor({ state: "visible" });
    await query.fill("Arcfield A14");
    if (path === "direct") await page.getByRole("button", { name: "Search", exact: true, disabled: false }).waitFor();
    const inputWallMs = performance.now() - start;
    await query.press("Enter");
    await page.getByRole("button", { name: "Confirm Arcfield A14", exact: true }).waitFor();
    const candidateWallMs = performance.now() - start;
    const browserTimings = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const round = value => Math.round(value);
      const resources = [nav, ...performance.getEntriesByType("resource")].map(entry => ({
        path: new URL(entry.name).pathname, type: entry.initiatorType, bytes: entry.transferSize,
        startMs: round(entry.startTime), endMs: round(entry.responseEnd),
      }));
      return {
        ttfbMs: round(nav.responseStart), htmlEndMs: round(nav.responseEnd),
        domContentLoadedMs: round(nav.domContentLoadedEventEnd), loadMs: round(nav.loadEventEnd),
        milestones: Object.fromEntries([...performance.getEntriesByType("paint"), ...performance.getEntriesByType("mark")]
          .map(entry => [entry.name, round(entry.startTime)])),
        candidateObservedMs: round(performance.now()),
        transferBytes: resources.reduce((sum, item) => sum + item.bytes, 0),
        ...window.partlinkBenchmark,
        resources,
      };
    });
    const runtime = await cdp.send("Performance.getMetrics");
    if (profile) {
      const trace = await cdp.send("Profiler.stop");
      await writeFile(target + "/" + label + "-startup.cpuprofile", JSON.stringify(trace.profile));
    }
    return {
      path, cpuRate, index, profile, commitOrLoadWallMs: Math.round(commitOrLoadWallMs),
      inputWallMs: Math.round(inputWallMs), candidateWallMs: Math.round(candidateWallMs),
      searchWallMs: Math.round(candidateWallMs - inputWallMs),
      browserHeapBytes: runtime.metrics.find(item => item.name === "JSHeapUsedSize")?.value,
      ...browserTimings,
      cpu: Object.fromEntries(runtime.metrics.filter(item => ["TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration"].includes(item.name))
        .map(item => [item.name, Math.round(item.value * 1000)])),
      ocrRequests,
    };
  } finally {
    await context.close();
  }
}

try {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(1500) });
      await response.body?.cancel();
      if (response.ok) break;
    } catch { /* Wait for the production listener. */ }
    if (attempt >= 45 || server.exitCode !== null) throw new Error("The production server did not start.");
    await delay(500);
  }
  browser = await chromium.launch({ channel: "chrome" });
  browserVersion = browser.version();
  for (let index = 1; index <= runs + 2; index++) {
    const scenarios = index <= runs ? (index % 2 ? ["direct", "legacy"] : ["legacy", "direct"]) : ["direct"];
    for (const path of scenarios) {
      const cpu = index === runs + 1 ? 1 : 4;
      let sample;
      try { sample = await measure(path, cpu, index, index === runs + 2); }
      catch (error) { sample = { path, cpuRate: cpu, index, error: String(error).split("\n")[0] }; }
      samples.push(sample);
      console.log(JSON.stringify({ path, index, cpu, ready: sample.milestones?.overview_submit, playwright: sample.inputWallMs, found: sample.candidateWallMs, error: sample.error }));
      await writeFile(target + "/" + label + ".json", JSON.stringify({
        browser: browserVersion, profile: "360 × 800, HTTP cache disabled, 1.6 Mbps down, 150 ms latency; per-sample CPU rate",
        samples,
      }, null, 2) + "\n");
    }
  }
} finally {
  await browser?.close();
  if (server.exitCode === null) server.kill();
  await stopped;
}
