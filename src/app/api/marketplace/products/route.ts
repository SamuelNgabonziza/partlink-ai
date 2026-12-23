import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { z } from "zod";
import { authConfig } from "../../../../auth/config";

const categoryEnum = z.enum(["keyboard", "touchpad", "screen", "battery", "motherboard", "charger", "other"]);
const conditionEnum = z.enum(["new", "used", "refurbished", "unspecified"]);
const availabilityEnum = z.enum(["in-stock", "out-of-stock", "backorder", "pre-order"]);

const productSchema = z.object({
  manufacturer: z.string().trim().min(1).max(120),
  model: z.string().trim().min(1).max(240),
  partNumber: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(240),
  category: categoryEnum,
  specifications: z.record(z.string(), z.string().max(200)).optional().default({}),
  condition: conditionEnum,
  unitPriceMinor: z.number().int().min(0).max(900000000000),
  currency: z.string().regex(/^[A-Z]{3}$/).default("UGX"),
  stockQuantity: z.number().int().min(0).default(0),
  availability: availabilityEnum.default("in-stock"),
  imageUrls: z.array(z.string().url()).max(10).optional().default([]),
});

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().max(120).optional(),
  category: categoryEnum.optional(),
  manufacturer: z.string().max(120).optional(),
  condition: conditionEnum.optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).default("UGX"),
  sort: z.enum(["price-asc", "price-desc", "newest", "relevance"]).default("relevance"),
});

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

async function requireVerifiedSupplier(client: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error("Unauthorized");
  const { data: profile, error: pErr } = await client
    .from("supplier_profiles")
    .select("verification_status")
    .eq("user_id", data.user.id)
    .single();
  if (pErr || !profile || profile.verification_status !== "verified") {
    throw new Error("Supplier not verified");
  }
  return data.user.id;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(url.searchParams));
    const client = await createClient();

    let queryBuilder = client
      .from("partlink_marketplace.supplier_products")
      .select(
        "id, manufacturer, model, part_number, name, category, specifications, condition, unit_price_minor, currency, stock_quantity, availability, image_urls, published_at, created_at",
        { count: "exact" },
      )
      .eq("status", "published")
      .eq("availability", "in-stock")
      .gt("stock_quantity", 0);

    if (query.search) {
      queryBuilder = queryBuilder.or(
        `name.ilike.%${query.search}%,manufacturer.ilike.%${query.search}%,model.ilike.%${query.search}%,part_number.ilike.%${query.search}%`,
      );
    }
    if (query.category) queryBuilder = queryBuilder.eq("category", query.category);
    if (query.manufacturer) queryBuilder = queryBuilder.ilike("manufacturer", `%${query.manufacturer}%`);
    if (query.condition) queryBuilder = queryBuilder.eq("condition", query.condition);
    if (query.minPrice !== undefined) queryBuilder = queryBuilder.gte("unit_price_minor", query.minPrice);
    if (query.maxPrice !== undefined) queryBuilder = queryBuilder.lte("unit_price_minor", query.maxPrice);

    const sortMap = {
      "price-asc": { column: "unit_price_minor", ascending: true },
      "price-desc": { column: "unit_price_minor", ascending: false },
      "newest": { column: "created_at", ascending: false },
      "relevance": { column: "created_at", ascending: false },
    } as const;
    const { column, ascending } = sortMap[query.sort];
    queryBuilder = queryBuilder.order(column, { ascending });

    const from = (query.page - 1) * query.limit;
    queryBuilder = queryBuilder.range(from, from + query.limit - 1);

    const { data, error, count } = await queryBuilder;
    if (error) throw error;

    return Response.json({
      products: data ?? [],
      pagination: {
        page: query.page,
        limit: query.limit,
        total: count ?? 0,
        totalPages: Math.max(1, Math.ceil((count ?? 0) / query.limit)),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch products";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const client = await createClient();
    const supplierId = await requireVerifiedSupplier(client);

    const body = await request.json();
    const parsed = productSchema.parse(body);

    const { data, error } = await client
      .from("partlink_marketplace.supplier_products")
      .insert({
        supplier_id: supplierId,
        manufacturer: parsed.manufacturer,
        model: parsed.model,
        part_number: parsed.partNumber,
        name: parsed.name,
        category: parsed.category,
        specifications: parsed.specifications,
        condition: parsed.condition,
        unit_price_minor: parsed.unitPriceMinor,
        currency: parsed.currency,
        stock_quantity: parsed.stockQuantity,
        availability: parsed.availability,
        image_urls: parsed.imageUrls,
        status: "published",
        published_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw error;

    return Response.json({ product: data }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create product";
    const status = message === "Unauthorized" ? 401 : message === "Supplier not verified" ? 403 : 400;
    return Response.json({ error: message }, { status });
  }
}