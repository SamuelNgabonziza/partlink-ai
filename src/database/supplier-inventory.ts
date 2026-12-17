import "server-only";

import type { Database } from "./database.generated";

export type InventoryRow = Database["public"]["Views"]["supplier_inventory_rows"]["Row"];
export type InventoryPage = {
  summary: { total: number; available: number; unavailable: number; low: number };
  totalFound: number;
  rows: InventoryRow[];
  recent: Pick<InventoryRow, "id" | "part_number" | "updated_at">[];
};
