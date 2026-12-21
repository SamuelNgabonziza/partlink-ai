import "server-only";

import { createClient } from "@supabase/supabase-js";
import { authConfig } from "../auth/config";
import type { Database, Json } from "./database.generated";
import type { marketplaceSpecLabels } from "../supplier/marketplace";

export type PublicSupplier = { supplier_name: string; locality: string; country_code: string };
export type MarketplaceOffer = PublicSupplier & {
  supplier_id: string; listing_id: string; manufacturer: string; model: string; part_number: string; category: string;
  component_name: string; specifications: Partial<Record<keyof typeof marketplaceSpecLabels, string>>; supplier_declares_fit: boolean;
  condition: string; availability: string; currency: string; price_minor: number; updated_at: string;
};
export type MarketplaceResult = Omit<MarketplaceOffer, "specifications"> & { match: "exact-identifier" | "potential-alternative" | "search-result" };

export function marketplaceClient() {
  const config = authConfig();
  if (!config) throw new Error("Marketplace is not configured.");
  return createClient<Database>(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store",
      signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000) }) },
  });
}

export async function findMarketplaceOffers(query: Json, signal?: AbortSignal) {
  const read = marketplaceClient().rpc("find_marketplace_offers", { p_filters: query });
  const { data, error } = await (signal ? read.abortSignal(signal) : read);
  if (error || !Array.isArray(data)) throw new Error("Marketplace search unavailable.");
  return data as MarketplaceResult[];
}

export async function getMarketplaceOffer(id: string) {
  const { data, error } = await marketplaceClient().rpc("get_marketplace_offer", { p_listing: id });
  if (error) throw new Error("Marketplace offer unavailable.");
  return data as MarketplaceOffer | null;
}

export async function getMarketplaceSupplier(id: string) {
  const { data, error } = await marketplaceClient().rpc("get_marketplace_supplier", { p_supplier: id });
  if (error) throw new Error("Marketplace supplier unavailable.");
  return data as PublicSupplier | null;
}
