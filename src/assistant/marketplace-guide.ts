import type { AssistantInput, AssistantResult } from "./contracts.ts";
import { containsSensitiveText, within } from "./endpoint.ts";
import type { MarketplaceModel } from "./gemini-marketplace.ts";
import { marketplaceContext, type MarketplaceContext } from "./marketplace-contract.ts";
import { marketplacePath, marketplaceSearch } from "../supplier/marketplace.ts";
import { missingDirectory, marketplaceSummary, queryMarketplace, resolveMarketplaceFilters, validHighlights, type ReadMarketplace } from "./marketplace-service.ts";

export function publicSearchText(value: string) {
  return value.length <= 320 && !containsSensitiveText(value) &&
    !/(?:https?:\/\/|\b(?:private|confidential|invoice|client name|full name|my address|phone|whatsapp|customer name|account number|serial|password|token|secret|order id)\b|\+\d[\d -]{7,}|\b0\d{8,}\b|\b[0-9a-f]{8}-[0-9a-f]{4}-)/i.test(value);
}

async function optionalInference<T>(call: (signal: AbortSignal) => Promise<T>, outer: AbortSignal, limit: number) {
  const signal = AbortSignal.any([AbortSignal.timeout(limit), outer]);
  try { return await within(call(signal), signal); } catch { return null; }
}

export async function guideMarketplace(input: AssistantInput, read: ReadMarketplace, signal: AbortSignal, model?: MarketplaceModel): Promise<AssistantResult> {
  const directory = missingDirectory(input.message);
  const label = directory ? "Directory unavailable" : "Marketplace search";
  const base = { label, mode: "local" as const, task: "understand" as const, usedTools: [] };
  const action = (href: string) => ({ kind: "sourcing" as const, label: "Open marketplace", href, confirmation: false });
  if (directory) return { ...base, summary: directory === "technician"
    ? "PartLink does not have a verified technician directory. Supplier listings are available in the marketplace."
    : "PartLink does not have a verified manufacturer or producer directory. Marketplace listings can be searched by manufacturer.",
    actions: [action(marketplacePath)] };

  const prior = input.marketplaceContext;
  const canUseModel = model && input.sharePublicMarketplaceQuestion && !input.privatePartId && !input.requestId && !input.estimate &&
    publicSearchText(input.message) && Object.values(prior ?? {}).every(value => value === undefined || publicSearchText(value));
  const plan = canUseModel ? await optionalInference(deadline => model.plan({ question: input.message, prior }, deadline), signal, 6500) : null;
  signal.throwIfAborted();
  const filters = resolveMarketplaceFilters(input.message, prior, plan?.filters);
  const context = marketplaceContext.safeParse(filters);
  if (!context.success) return { ...base, summary: "Enter a shorter product name and a valid budget and currency, such as UGX 150,000.",
    actions: [action(marketplacePath)] };
  const fullSearch = marketplaceSearch(filters);
  const actions = [action(fullSearch.url(marketplacePath, 1))];
  const search = await queryMarketplace(filters, read, signal);
  if (search.status !== "ready") {
    // Preserve the last valid query when a refinement contains an invalid amount.
    const previous = (prior ?? {}) as MarketplaceContext;
    return { ...base, summary: search.message, actions, marketplace: { filters: search.status === "clarify" && filters.currency ? { ...previous, q: filters.q } : filters,
      offers: [], highlights: [], comparison: false } };
  }

  const result = plan && model && search.offers.length > 0 ? await optionalInference(deadline => model.explain(plan, search.offers, filters, deadline), signal, 6000) : null;
  const highlights = result ? validHighlights(search.offers, filters, result.highlights) : [];
  const explanationVerified = result && highlights.length > 0;
  const usedLiveSearch = Boolean(plan && model?.kind === "live");
  const comparison = /\b(?:compare|comparison|cheaper|cheapest|by price|prices|recommend|which one)\b/i.test(input.message);
  const contact = /\b(?:supplies it|contact (?:them|the supplier))\b/i.test(input.message);
  const specifications = /\bspecifications?\b/i.test(input.message) || !search.offers.length;
  const requirements = specifications && /^resistors?$/i.test(filters.q ?? "")
    ? "For a replacement resistor, check the resistance, power rating, tolerance and package before choosing a listing."
    : specifications && /^(?:(?:digital|analog) )?multimeters?$/i.test(filters.q ?? "")
      ? "For general electronics work, check the meter's voltage and resistance ranges, continuity mode and the safety rating needed for the circuit."
      : "";
  const summary = [marketplaceSummary(search.offers, filters), requirements].filter(Boolean).join(" ") + (contact && search.offers.length
    ? " Open the supplier profile from the offer. If the listing accepts quotation requests, open the listing to contact the supplier through PartLink." : "");
  const followUp = explanationVerified && result.next === "ask-budget" && !filters.max
    ? "What currency and maximum budget should I use?"
    : explanationVerified && result.next === "ask-location" && !filters.location ? "Is there a town or country you want to search?" : undefined;
  return { ...base, mode: usedLiveSearch ? "model-guidance" : "local",
    marketplaceMode: usedLiveSearch ? "gemini" : plan && model?.kind === "controlled" ? "controlled" : "local",
    marketplaceModelId: usedLiveSearch ? plan?.modelId : undefined,
    summary, actions, followUp,
    marketplace: { filters, offers: search.offers, highlights: explanationVerified ? highlights : [], comparison } };
}
