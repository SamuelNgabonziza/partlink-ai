import { expect, type Page } from "@playwright/test";

export async function expectNunito(page: Page, screen: string) {
  await expect(page.getByRole("main").last()).toBeVisible();
  const result = await page.evaluate(async () => {
    await document.fonts.ready;
    const root = getComputedStyle(document.documentElement).fontFamily;
    const names = root.split(",").map(name => name.trim().replace(/["']/g, "").toLowerCase());
    const mismatches: Array<{ tag: string; family: string }> = [];
    for (const element of document.body.querySelectorAll("*")) {
      if (!(element instanceof HTMLElement) || !element.getClientRects().length) continue;
      const family = getComputedStyle(element).fontFamily;
      if (family !== root) mismatches.push({ tag: element.tagName, family });
      if (element instanceof HTMLInputElement && element.type === "file") {
        const picker = getComputedStyle(element, "::file-selector-button").fontFamily;
        if (picker !== root) mismatches.push({ tag: "file-picker", family: picker });
      }
    }
    const loaded = [...document.fonts].some(face =>
      face.family.replace(/["']/g, "").toLowerCase() === names[0] && face.status === "loaded");
    return { names, mismatches, loaded };
  });
  expect(result.names[0], screen).toMatch(/^nunito(?:_[a-f0-9]+)?$/);
  expect(result.names.slice(1), screen).toEqual(["system-ui", "sans-serif"]);
  expect(result.loaded, screen).toBe(true);
  expect(result.mismatches, screen).toEqual([]);
}

export async function expectNunitoMatrix(page: Page, screen: string) {
  const scheme = await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const viewport = page.viewportSize();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const scenario = `${screen}, ${width}px, ${colorScheme}`;
      await expectNunito(page, scenario);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), scenario).toBeLessThanOrEqual(width);
    }
  }
  await page.emulateMedia({ colorScheme: scheme });
  if (viewport) await page.setViewportSize(viewport);
}

export async function expectRenderedNunito(page: Page, selector: string) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.filter(font => font.glyphCount > 0)).toEqual([
      expect.objectContaining({
        familyName: "Nunito ExtraLight",
        postScriptName: expect.stringMatching(/^Nunito-ExtraLight(?:-[A-Za-z]+)?$/),
        isCustomFont: true,
      }),
    ]);
  } finally {
    await session.detach();
  }
}
