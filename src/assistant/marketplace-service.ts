import { marketplaceSearch } from "../supplier/marketplace.ts";
import { formatMoney, isCurrency, parseMoney } from "../workflow/quotation.ts";
import { listing, type Listing, type MarketplaceContext, type MarketplaceHighlight } from "./marketplace-contract.ts";

export type ReadMarketplace = (query: ReturnType<typeof marketplaceSearch>["query"], signal: AbortSignal) => Promise<readonly unknown[]>;

export function isMarketplaceQuestion(message: string, context?: MarketplaceContext) {
  const text = message.toLowerCase();
  if (/\b(?:my order|my listing|upload|import|repair estimate|repair costs?)\b/.test(text)) return false;
  return /\b(?:marketplace|published offers|(?:products|equipment) (?:are )?available|who (?:sells|stocks)|where (?:can i |to )?(?:buy|source)|find me|recommended equipment|afford|compare (?:these |the )?(?:products|listings|prices)|(?:technician|manufacturer|producer) (?:near|directory)|(?:need|want|looking for) (?:an? |some )?(?:digital |analog )?(?:multimeters?|equipment|parts?|components?|oscilloscopes?|soldering stations?|resistors?|capacitors?)|(?:find|buy|browse|search for|show me) (?:an? |some |all )?(?:products|equipment|suppliers?|(?:digital |analog )?multimeters?|oscilloscopes?|soldering stations?|resistors?|capacitors?|technicians?|manufacturers?|producers?)|find suppliers)\b/.test(text)
    || Boolean(context && /\b(?:ugx|kes|usd|shillings|budget|cheaper|cheapest|under|price|how much|compare|in stock|new|used|refurbished|near|specifications?|what about|only|show|those|these|ones|which one|recommend|supplies|contact)\b/.test(text));
}

export function missingDirectory(message: string) {
  if (/\b(?:find|near|directory|discover)\b.*\btechnicians?\b|\btechnicians?\b.*\bnear\b/i.test(message)) return "technician";
  if (/\b(?:find|directory|discover)\b.*\b(?:manufacturers?|producers?)\b/i.test(message)) return "manufacturer";
  return null;
}

function explicitLimits(message: string) {
  const money = message.match(/\b(UGX|KES|USD)\s*([0-9][0-9,]*(?:\.[0-9]+)?)|\b([0-9][0-9,]*(?:\.[0-9]+)?)\s*(UGX|KES|USD)\b/i);
  const code = (money?.[1] ?? money?.[4] ?? message.match(/\b(UGX|KES|USD)\b/i)?.[1])?.toUpperCase();
  const amount = (money?.[2] ?? money?.[3] ?? message.match(/\b(?:under|below|up to|at most|budget(?: of)?)\s+([0-9][0-9,]*(?:\.[0-9]+)?)/i)?.[1])?.replaceAll(",", "");
  return { currency: isCurrency(code) ? code : undefined, amount };
}

export function resolveMarketplaceFilters(message: string, prior: MarketplaceContext = {}, proposed: MarketplaceContext = {}): MarketplaceContext {
  const { currency: explicitCurrency, amount } = explicitLimits(message);
  const newQuery = message.match(/\b(?:find me|look for|looking for|search (?:the )?(?:partlink )?marketplace for|search for|show me|find|buy|i need|i want)\s+(?:(?:a|an|some|the)\s+)?([^?.!;]+?)(?:\s+(?:(?:for\s+)?(?:under|below|up to|at most|within)|in stock|near)\b|[?.!;]|$)/i)?.[1]?.trim();
  const subject = newQuery?.replace(/\s+(?:on|in|from)\s+(?:the\s+)?(?:partlink\s+)?marketplace\s*$/i, "");
  const query = subject && !/^(?:products|offers|equipment|suppliers\b.*|cheaper.*|these.*|published.*|anything.*|all.*)$/i.test(subject)
    ? subject.slice(0, 120) : undefined;
  // An explicit currency or budget always overrides the model. A change of currency discards the old numeric cap.
  const currency = explicitCurrency ?? prior.currency ?? proposed.currency;
  const max = amount ?? (!prior.currency || currency === prior.currency ? prior.max : undefined);
  const condition = /\brefurbished\b/i.test(message) ? "refurbished" : /\bused\b/i.test(message) ? "used" : /\b(?:only new|brand new|new ones)\b/i.test(message) ? "new" : undefined;
  const availability = /\b(?:in stock|available now)\b/i.test(message) ? "in-stock" : undefined;
  const sort = /\b(?:cheaper|cheapest|lowest price|by price)\b/i.test(message) ? "price-asc" : undefined;
  return { q: proposed.q?.trim() || query || prior.q, location: proposed.location || prior.location,
    currency, max, condition: condition ?? proposed.condition ?? prior.condition,
    availability: availability ?? proposed.availability ?? prior.availability,
    sort: sort ?? proposed.sort ?? prior.sort };
}

export async function queryMarketplace(filters: MarketplaceContext, search: ReadMarketplace, signal: AbortSignal) {
  const prepared = marketplaceSearch(filters);
  if (prepared.issue) return { status: "clarify" as const, message: prepared.issue, offers: [] as Listing[] };
  try {
    const rows = await search(prepared.query, signal);
    const checked = rows.slice(0, 20).flatMap(row => {
      const parsed = listing.safeParse(row);
      if (!parsed.success) return [];
      const item = parsed.data;
      if ((filters.currency && item.currency !== filters.currency)
        || (filters.condition && item.condition !== filters.condition) || (filters.availability && item.availability !== filters.availability)
        || (filters.max && filters.currency && item.price_minor > parseMoney(filters.max, filters.currency))) return [];
      return [item];
    });
    const offers = [...new Map(checked.map(item => [item.listing_id, item])).values()].slice(0, 6);
    return { status: "ready" as const, message: "", offers };
  } catch {
    return { status: "unavailable" as const, message: "Marketplace results could not be loaded. Try again or open the marketplace.", offers: [] as Listing[] };
  }
}

export function validHighlights(offers: Listing[], filters: MarketplaceContext, selections: readonly { index: number; reason: MarketplaceHighlight["reason"] }[]) {
  return selections.flatMap(({ index, reason }) => {
    const row = offers[index];
    if (!row) return [];
    const valid = reason === "within-budget" ? Boolean(filters.max && filters.currency === row.currency && row.price_minor <= parseMoney(filters.max, row.currency))
      : reason === "reported-in-stock" ? row.availability === "in-stock"
        : offers.length > 1 && offers.every(item => item.currency === row.currency && item.price_minor >= row.price_minor);
    return valid ? [{ listingId: row.listing_id, reason }] : [];
  });
}

export function marketplaceSummary(offers: Listing[], filters: MarketplaceContext) {
  const budget = filters.max && filters.currency ? " within " + formatMoney(parseMoney(filters.max, filters.currency), filters.currency) : "";
  if (!offers.length) return "No published offers match this search" + budget + ". Try a broader search or a different budget.";
  return "Showing " + offers.length + (offers.length === 1 ? " published offer" : " published offers") + budget +
    ". Prices and availability are supplier-reported. Check delivery charges and fit separately.";
}
