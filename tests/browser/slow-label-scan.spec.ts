import { expect, test } from "@playwright/test";

test("a cold label scan can finish after a slow initial worker download", async ({ page, baseURL }) => {
  test.setTimeout(100_000);
  test.skip(process.env.PARTLINK_AUTH_TEST_ACTIVE !== "1", "Uses a generated label and the local test server");
  await page.goto("/assistant");
  await page.getByRole("button", { name: "Add attachment" }).click();
  const label = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 320;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#182526";
    context.font = "bold 54px monospace";
    ["COMPONENT LABEL", "PART: AX-T14-201"].forEach((line, index) => context.fillText(line, 65, 95 + index * 66));
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  const outbound: string[] = [];
  page.on("request", request => {
    if (request.method() === "POST" || (request.url().startsWith("http") && new URL(request.url()).origin !== new URL(baseURL!).origin)) {
      outbound.push(request.method());
    }
  });
  let languageRequests = 0;
  let languageStartedBeforeCore = false;
  await page.context().route("**/ocr/eng.traineddata.gz", async route => {
    languageRequests++;
    await route.continue();
  });
  await page.context().route("**/ocr/tesseract-core*-lstm.wasm.js", async route => {
    languageStartedBeforeCore = languageRequests === 1;
    await route.continue();
  });
  await page.route("**/ocr/worker.min.js", async route => {
    // Reproduce a cold download exceeding the former 25-second deadline.
    await new Promise(resolve => setTimeout(resolve, 26_000));
    await route.continue();
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: "isolated-label.png", mimeType: "image/png", buffer: Buffer.from(label, "base64"),
  });
  await page.getByRole("button", { name: "Read label on this device" }).click();
  await expect(page.getByText(/The first scan may take a minute/)).toBeVisible();
  const composer = page.getByRole("textbox", { name: "Message PartLink AI" });
  await expect(composer).toHaveValue("Part: AX-T14-201", { timeout: 80_000 });
  expect(languageStartedBeforeCore).toBe(true);
  expect(languageRequests).toBe(1);
  expect(outbound).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("local-scan.png") });
});
