import type { PrivatePartSummary } from "./import-contract";
export type { PrivatePartSummary } from "./import-contract";

export async function readPrivateCatalogue(owner: string, signal?: AbortSignal) {
  const items: PrivatePartSummary[] = [];
  let next: string | null = null;
  do {
    const response = await fetch("/api/account/catalogue" + (next ? "?after=" + encodeURIComponent(next) : ""), {
      headers: { "X-PartLink-Account": owner }, cache: "no-store", ...(signal ? { signal } : {}),
    });
    if (!response.ok) throw new Error("Private catalogue storage is unavailable. Reopen your account and try again.");
    const page = await response.json() as { items: PrivatePartSummary[]; next: string | null };
    items.push(...page.items);
    next = page.next;
  } while (next && items.length < 2000);
  return { items, limited: Boolean(next) };
}
