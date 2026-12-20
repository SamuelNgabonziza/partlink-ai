import { z } from "zod";

const currency = z.enum(["UGX", "KES", "USD"]);
export const marketplaceContext = z.object({
  q: z.string().trim().max(120).optional(),
  location: z.string().trim().max(120).optional(),
  currency: currency.optional(),
  max: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/).optional(),
  condition: z.enum(["new", "used", "refurbished"]).optional(),
  availability: z.literal("in-stock").optional(),
  sort: z.literal("price-asc").optional(),
}).strict();
export type MarketplaceContext = z.infer<typeof marketplaceContext>;

export const listing = z.object({
  listing_id: z.guid(), supplier_id: z.guid(), component_name: z.string().min(1).max(180),
  manufacturer: z.string().max(120), model: z.string().max(160), part_number: z.string().max(160),
  supplier_name: z.string().min(1).max(160), locality: z.string().max(120), country_code: z.string().max(2),
  condition: z.string().max(30), availability: z.string().max(30), currency,
  price_minor: z.number().int().min(1).max(900_000_000_000),
}).strip();

export const marketplaceAnswer = z.object({
  filters: marketplaceContext,
  offers: z.array(listing).max(6),
  highlights: z.array(z.object({
    listingId: z.guid(),
    reason: z.enum(["within-budget", "lowest-returned-price", "reported-in-stock"]),
  }).strict()).max(3),
  comparison: z.boolean(),
}).strict();
export type Listing = z.infer<typeof listing>;
export type MarketplaceHighlight = z.infer<typeof marketplaceAnswer>["highlights"][number];
