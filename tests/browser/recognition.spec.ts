import { mkdir, writeFile } from "node:fs/promises";
import { openDisclosure } from "./disclosures";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const artifacts = process.env.PARTLINK_ARTIFACTS ?? "artifacts/phase4";
const samples = [
  { name: "clean", lines: ["ARCFIELD A14", "MODEL A14-100", "PART AX-T14-201"], models: ["Arcfield A14"], parts: ["AX-T14-201"], angle: 0, ink: "#182526" },
  { name: "rotated", lines: ["NORTHWIND N13", "MODEL N13-200", "PART NW-K13-301"], models: ["Northwind N13"], parts: ["NW-K13-301"], angle: 4, ink: "#283039" },
  { name: "low-contrast", lines: ["ARCFIELD A14S", "MODEL A14S-110"], models: ["Arcfield A14S"], parts: [], angle: 0, ink: "#949494" },
  { name: "ambiguous", lines: ["ARCFIELD A14", "ARCFIELD A14S"], models: ["Arcfield A14", "Arcfield A14S"], parts: [], angle: 0, ink: "#182526" },
  { name: "unsupported", lines: ["EXAMPLE X99", "PART NN-P55-900"], models: [], parts: [], angle: 0, ink: "#182526" },
  { name: "blank", lines: [], models: [], parts: [], angle: 0, ink: "#182526" },
  { name: "part-confusable-O", lines: ["ARCFIELD A14", "MODEL A14-100", "PART AX-T14-2O1"], models: ["Arcfield A14"], parts: ["AX-T14-201"], angle: 2, ink: "#52585b" },
  { name: "model-confusable-O", lines: ["ARCFIELD", "MODEL A14S-11O"], models: ["Arcfield A14S"], parts: [], angle: 0, ink: "#182526" },
  { name: "compact-part", lines: ["NORTHWIND N13", "P/N NWK13301"], models: ["Northwind N13"], parts: ["NW-K13-301"], angle: 0, ink: "#182526" },
  { name: "unknown-nearby", lines: ["ARCFIELD", "MODEL A14S-117", "PART AX-T14-207"], models: [], parts: [], angle: 0, ink: "#182526" },
];

async function renderLabel(page: Page, sample: typeof samples[number]) {
  const base64 = await page.evaluate(({ lines, angle, ink }) => {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 320;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(65, 95);
    ctx.rotate(angle * Math.PI / 180);
    ctx.fillStyle = ink;
    ctx.font = "bold 43px monospace";
    lines.forEach((line, index) => ctx.fillText(line, 0, index * 66));
    return canvas.toDataURL("image/png").split(",")[1]!;
  }, sample);
  return Buffer.from(base64, "base64");
}

test("browser-local OCR benchmark with ten self-generated labels", async ({ page, context, browser, baseURL }) => {
  test.setTimeout(180_000);
  const external: string[] = [];
  await context.route("**/*", async route => {
    if (new URL(route.request().url()).origin !== new URL(baseURL!).origin) {
      external.push(route.request().url());
      await route.abort();
    } else await route.continue();
  });
  const nonReadMethods: string[] = [];
  page.on("request", request => {
    if (!["GET", "HEAD"].includes(request.method())) nonReadMethods.push(request.method());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "New repair job" }).click();
  const observations = [];
  for (const sample of samples) {
    const buffer = await renderLabel(page, sample);
    await openDisclosure(page, "Scan a device label");
    await page.getByLabel("Label image").setInputFiles({ name: sample.name + ".png", mimeType: "image/png", buffer });
    await expect(page.getByRole("img", { name: "Cropped label preview" })).toBeVisible();
    if (sample.name === "clean") await page.getByRole("slider", { name: "Trim left" }).press("ArrowRight");
    const started = Date.now();
    await page.getByRole("button", { name: "Read cropped label" }).click();
    const scanSummary = page.getByText(/OCR score \d+ \/ 100/);
    const diagnostics = page.locator("summary").filter({ hasText: "How the label was read" });
    const failed = page.getByRole("alert").filter({ hasText: "Label reading did not finish" });
    await expect(diagnostics.or(failed)).toBeVisible({ timeout: 36_000 });
    if (await diagnostics.count()) await openDisclosure(page, "How the label was read");
    const summary = await scanSummary.count() ? await scanSummary.innerText() : "";
    const matches = await page.getByRole("button", { name: /^Confirm (Arcfield|Northwind)/ }).allTextContents();
    const directMatches = await page.getByRole("listitem").filter({
      has: page.getByRole("button", { name: /^Confirm (Arcfield|Northwind)/ }),
      hasNotText: "Part reference",
    }).getByRole("button").allTextContents();
    const partsLine = page.getByText(/^Part identifiers:/);
    const extractedParts = await partsLine.count() ?
      (await partsLine.innerText()).replace("Part identifiers: ", "").replace(/\.$/, "").split(", ") : [];
    const match = summary.match(/OCR score (\d+) \/ 100 · (\d+) ms/);
    observations.push({
      sample: sample.name,
      expectedModels: sample.models,
      models: matches.map(value => value.replace("Confirm ", "")),
      directModels: directMatches.map(value => value.replace("Confirm ", "")),
      expectedParts: sample.parts,
      parts: extractedParts,
      processingMs: match ? Number(match[2]) : null,
      interactionMs: Date.now() - started,
      ocrScore: match ? Number(match[1]) : null,
      failure: summary ? null : "OCR unavailable or timed out",
    });
    if (sample.name === "clean") {
      await mkdir(artifacts, { recursive: true });
      await page.screenshot({ path: artifacts + "/desktop-label-ocr.png", fullPage: true, animations: "disabled" });
    }
  }
  await mkdir(artifacts, { recursive: true });
  const sameSet = (actual: string[], expected: string[]) => JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort());
  const report = {
    method: "Chromium, synthetic canvas PNGs, fresh worker per scan, increasing HTTP cache warmth",
    browser: browser.version(),
    matchingModelSets: observations.filter(item => !item.failure && sameSet(item.models, item.expectedModels)).length,
    matchingDirectModelSets: observations.filter(item => !item.failure && sameSet(item.directModels, item.expectedModels)).length,
    matchingPartSets: observations.filter(item => !item.failure && sameSet(item.parts, item.expectedParts)).length,
    externalRequests: external,
    nonReadMethods,
    observations,
  };
  await writeFile(artifacts + "/ocr-benchmark.json", JSON.stringify(report, null, 2) + "\n");
  expect(external).toEqual([]);
  expect(nonReadMethods).toEqual([]);
  expect(observations[0]).toMatchObject({ models: ["Arcfield A14"], parts: ["AX-T14-201"], failure: null });
  expect(observations.find(item => item.sample === "unsupported")?.models).toEqual([]);
  expect(observations.find(item => item.sample === "blank")?.models).toEqual([]);
  await openDisclosure(page, "Choose a model from the list");
  await expect(page.getByLabel("Choose manually")).toBeEnabled();
});

test("ordinary text lookup does not load OCR assets", async ({ page }) => {
  const ocrRequests: string[] = [];
  await page.route("**/ocr/**", async route => {
    ocrRequests.push(new URL(route.request().url()).pathname);
    await route.abort();
  });
  await page.goto("/");
  const input = page.getByLabel("Search the repair catalogue");
  await expect(page.getByRole("button", { name: "Search", exact: true })).toBeEnabled();
  await input.fill("Arcfield A14");
  await input.press("Enter");
  await expect(page.getByRole("button", { name: "Confirm Arcfield A14", exact: true })).toBeVisible();
  expect(ocrRequests).toEqual([]);
});

test("typed symptom matching suggests a category without fetching models or inferring fit", async ({ page, baseURL }) => {
  const unwantedRequests: string[] = [];
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(baseURL!).origin && !url.pathname.startsWith("/ocr/")) return route.continue();
    unwantedRequests.push(url.pathname);
    return route.abort();
  });
  await page.goto("/");
  const input = page.getByLabel("Search the repair catalogue");
  await input.fill("Arcfield A14: the cursor drifts as my fingers move over the surface");
  await input.press("Enter");
  await expect(page.getByText(/The request suggests a touchpad/)).toBeVisible();
  await page.getByRole("button", { name: "Confirm Arcfield A14", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Component", exact: true })).toHaveValue("touchpad-assembly");
  await expect(page.getByLabel("Candidate part")).toHaveValue("");
  await page.getByRole("button", { name: "Check compatibility", exact: true }).click();
  await expect(page.getByText("Not enough evidence to confirm fit", { exact: true })).toBeVisible();
  expect(unwantedRequests).toEqual([]);
});

test("core text workflow stays usable without OCR downloads on a constrained network", async ({ page, context, browser, browserName }) => {
  test.skip(browserName !== "chromium", "Network and CPU emulation require Chromium CDP");
  test.setTimeout(120_000);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 100_000,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.setViewportSize({ width: 360, height: 800 });
  const ocrRequests: string[] = [];
  await context.route("**/ocr/**", async route => { ocrRequests.push(route.request().url()); await route.abort(); });
  const started = Date.now();
  await page.goto("/", { waitUntil: "load" });
  await page.getByRole("button", { name: "New repair job" }).click();
  await expect(page.getByLabel("Model, part number or request")).toBeEditable();
  const searchReadyMs = Date.now() - started;
  await page.getByLabel("Model, part number or request").fill("Arcfield A14");
  await page.getByRole("button", { name: "Find matches" }).click();
  await expect(page.getByRole("button", { name: "Confirm Arcfield A14", exact: true })).toBeVisible();
  const interactiveLookupMs = Date.now() - started;
  const timings = await page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const dashboardResources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const entries = [navigation, ...dashboardResources];
    return {
      transferBytes: entries.reduce((total, entry) => total + entry.transferSize, 0),
      domContentLoadedMs: Math.round(navigation.domContentLoadedEventEnd),
      loadMs: Math.round(navigation.loadEventEnd),
      resources: entries.map(entry => ({ path: new URL(entry.name).pathname, initiator: entry.initiatorType,
        bytes: entry.transferSize, responseEndMs: Math.round(entry.responseEnd) })),
    };
  });
  await page.goto("about:blank");
  const directStart = performance.now();
  await page.goto("/", { waitUntil: "commit" });
  const overviewField = page.getByLabel("Search the repair catalogue");
  await expect(overviewField).toBeEditable({ timeout: 35_000 });
  await expect(page.getByRole("button", { name: "Search", exact: true })).toBeEnabled({ timeout: 35_000 });
  const overviewSearchReadyMs = Math.round(performance.now() - directStart);
  await overviewField.fill("Arcfield A14");
  await overviewField.press("Enter");
  await expect(page.getByRole("button", { name: "Confirm Arcfield A14", exact: true })).toBeVisible();
  const overviewInteractiveLookupMs = Math.round(performance.now() - directStart);
  await mkdir(artifacts, { recursive: true });
  await writeFile(artifacts + "/browser-performance.json", JSON.stringify({
    browser: browser.version(), profile: "cold cache, 360 x 800, 1.6 Mbps down, 150 ms latency, 4× CPU slowdown",
    ...timings, searchReadyMs, interactiveLookupMs, overviewSearchReadyMs, overviewInteractiveLookupMs, ocrRequests,
  }, null, 2) + "\n");
  expect(ocrRequests).toEqual([]);
  expect(timings.transferBytes).toBeLessThanOrEqual(250 * 1024);
});
