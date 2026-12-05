import type { Page } from "@playwright/test";

export async function openDisclosure(page: Page, label: string) {
  const summary = page.locator("summary").filter({ hasText: label });
  if (!await summary.evaluate(element => element.parentElement instanceof HTMLDetailsElement && element.parentElement.open)) {
    await summary.click();
  }
}
