import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { authConfig } from "../auth/config";
import type { CommercialRequest } from "../workflow/commercial-quotation";
import type { Database, Json } from "./database.generated";

export async function readCommercialQuotes(client: SupabaseClient<Database>, id?: string) {
  const { data, error } = await client.rpc("read_marketplace_quotes", id ? { p_request: id } : {});
  if (error || !Array.isArray(data)) throw new Error("Quotation records could not be loaded.");
  return data as CommercialRequest[];
}

export async function changeCommercialQuote(client: SupabaseClient<Database>, command: Json) {
  const { data, error } = await client.rpc("manage_marketplace_quote", { command });
  if (error?.code === "42501") throw new Error("The request or selected listing is unavailable for this account.");
  if (error?.code === "23514" || error?.code === "40001") throw new Error("The quotation changed, expired, or contains invalid terms. Refresh before trying again.");
  if (error || !data) throw new Error("The quotation could not be saved. Try again.");
  return data;
}

export async function marketplaceQuoteEnabled(listing: string) {
  const config = authConfig();
  if (!config) return false;
  const client = createClient<Database>(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(3000) }) } });
  const { data } = await client.rpc("marketplace_quote_enabled", { p_listing: listing });
  return data === true;
}
