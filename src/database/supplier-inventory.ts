import "server-only";

import { createClient } from "@supabase/supabase-js";
import { authConfig } from "../auth/config";
import type { Database } from "./database.generated";

export type InventoryRow = Database["public"]["Views"]["supplier_inventory_rows"]["Row"];
export type PublicOffer = Database["public"]["Functions"]["list_public_supplier_offers"]["Returns"][number];
export type InventoryPage = {
  summary: { total: number; available: number; unavailable: number; low: number };
  totalFound: number;
  rows: InventoryRow[];
  recent: Pick<InventoryRow, "id" | "part_number" | "updated_at">[];
};

export async function publicSupplierOffers(after: string | undefined) {
  const config = authConfig();
  if (!config) return null;
  const client = createClient<Database>(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  const { data, error } = await client.rpc("list_public_supplier_offers", after ? { p_after: after } : {});
  return error ? null : data;
}
