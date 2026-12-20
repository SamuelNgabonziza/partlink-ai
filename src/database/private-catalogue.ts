import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assistantTrainingFixturesEnabled } from "../assistant/training";
import type { Database } from "./database.generated";
import type { PrivatePartSummary } from "../catalogue/import-contract";
import { asObject, rights } from "../catalogue/import-contract";

type Client = SupabaseClient<Database>;
type Row = Database["public"]["Tables"]["catalogue_imports"]["Row"];
const summary = "id,manufacturer,model,part_number,category,attributes,price,currency,availability,source_reference,source_label,rights";

function part(row: Omit<Row, "owner_id" | "created_at" | "original_row">): PrivatePartSummary {
  const permission = rights.find(right => right === row.rights);
  if (!permission) throw new Error("Unexpected private catalogue permissions.");
  const attributes = Object.fromEntries(Object.entries(asObject(row.attributes))
    .filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  return {
    id: row.id, manufacturer: row.manufacturer, model: row.model, partNumber: row.part_number,
    category: row.category, attributes, price: row.price, currency: row.currency, availability: row.availability,
    sourceReference: row.source_reference, source: row.source_label, rights: permission,
  };
}

export async function listPrivateParts(client: Client, owner: string, after: string | null, signal?: AbortSignal) {
  let query = client.from("catalogue_imports").select(summary).eq("owner_id", owner).order("id").limit(101);
  if (!assistantTrainingFixturesEnabled()) query = query.neq("rights", "synthetic");
  if (after) query = query.gt("id", after);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw error;
  return { items: data.slice(0, 100).map(part), next: data.length > 100 ? data[99]!.id : null };
}

export async function getPrivatePartSummary(client: Client, owner: string, id: string, signal: AbortSignal) {
  const { data, error } = await client.from("catalogue_imports").select(summary).eq("owner_id", owner).eq("id", id).abortSignal(signal).maybeSingle();
  if (error) throw error;
  return data && (data.rights !== "synthetic" || assistantTrainingFixturesEnabled()) ? part(data) : null;
}

export async function getPrivatePart(client: Client, owner: string, id: string) {
  const { data, error } = await client.from("catalogue_imports").select(`${summary},original_row`)
    .eq("owner_id", owner).eq("id", id).maybeSingle();
  if (error) throw error;
  return data && (data.rights !== "synthetic" || assistantTrainingFixturesEnabled()) ? { ...part(data), original: data.original_row } : null;
}
