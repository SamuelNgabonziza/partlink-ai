import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { authConfig } from "../../../../../auth/config.ts";

async function createClient() {
  const config = authConfig();
  if (!config) throw new Error("Auth not configured");
  const jar = await cookies();
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => values.forEach(({ name, value, options }) => jar.set(name, value, options)),
    },
  });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const client = await createClient();

    const { data, error } = await client
      .from("partlink_marketplace.supplier_products")
      .select(
        "id, supplier_id, manufacturer, model, part_number, name, category, specifications, condition, unit_price_minor, currency, stock_quantity, availability, image_urls, published_at, created_at, supplier_profiles:supplier_id (trading_name, contact_email, rating)",
      )
      .eq("id", id)
      .eq("status", "published")
      .eq("availability", "in-stock")
      .gt("stock_quantity", 0)
      .single();

    if (error || !data) {
      return Response.json({ error: "Product not found" }, { status: 404 });
    }

    return Response.json({ product: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch product";
    return Response.json({ error: message }, { status: 400 });
  }
}