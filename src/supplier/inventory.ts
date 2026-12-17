import { formText } from "../auth/input.ts";
import { cleanText, readPart } from "../catalogue/import-contract.ts";
import { uuid } from "../sync/contracts.ts";
import { isCurrency, parseMoney } from "../workflow/quotation.ts";

export const stockFilters = { all: "All parts", available: "Available", unavailable: "Unavailable",
  low: "Low stock", published: "Published" } as const;
export type StockFilter = keyof typeof stockFilters;
export const conditions = { new: "New", used: "Used", refurbished: "Refurbished" } as const;
export const availabilityLabels = { "in-stock": "In stock", "out-of-stock": "Unavailable", backorder: "Backorder" } as const;

export function readInventorySearch(input: { q?: string; stock?: string; page?: string }) {
  const q = typeof input.q === "string" ? input.q.trim().slice(0, 120) : "";
  const filter = typeof input.stock === "string" && Object.hasOwn(stockFilters, input.stock) ? input.stock as StockFilter : "all";
  const page = typeof input.page === "string" && /^\d{1,5}$/.test(input.page) ? Math.max(1, Math.min(10_000, Number(input.page))) : 1;
  return { q, filter, page };
}

function specs(value: string) {
  if (value.length > 1600) throw new Error("Use at most 1,600 characters for specifications.");
  const values = new Map<string, string>();
  for (const line of value.split(/\r?\n/).filter(line => line.trim())) {
    const sep = line.indexOf("=");
    const name = line.slice(0, sep).trim().toLowerCase();
    const detail = cleanText(line.slice(sep + 1), 80).toLowerCase();
    if (sep < 1 || !/^[a-z][a-z0-9_-]{0,39}$/.test(name) || !detail || values.has(name) || values.size === 12) {
      throw new Error("Enter up to 12 distinct specifications, one name=value per line.");
    }
    values.set(name, detail);
  }
  return Object.fromEntries(values);
}

export function readInventoryForm(form: FormData) {
  const id = formText(form, "id");
  const revision = formText(form, "revision");
  if (!uuid(id) || !/^\d{1,10}$/.test(revision) || Number(revision) >= 2147483647) throw new Error("Reopen the inventory record before editing it.");
  if (form.get("reviewed") !== "yes") throw new Error("Confirm that you reviewed the part identity and specifications.");
  const quantity = formText(form, "quantity").trim();
  const availability = formText(form, "availability");
  const condition = formText(form, "condition");
  const currency = formText(form, "currency");
  if (!/^(?:0|[1-9]\d{0,5}|1000000)$/.test(quantity)) throw new Error("Enter a whole stock quantity between 0 and 1,000,000.");
  if (!Object.hasOwn(availabilityLabels, availability) || (availability === "in-stock" && Number(quantity) === 0)) {
    throw new Error("In-stock parts must have at least one unit. Choose a valid availability.");
  }
  if (!Object.hasOwn(conditions, condition)) throw new Error("Choose a valid part condition.");
  const price = isCurrency(currency) ? parseMoney(formText(form, "price"), currency) : null;
  if (price === null || price < 1 || price > 900000000000) throw new Error("Enter a positive selling price in UGX, KES or USD.");
  const publish = form.get("visibility") === "public";
  const authorized = form.get("publicationPermission") === "yes";
  if (publish && !authorized) throw new Error("Confirm you have permission to publish these product identifiers and offer details.");
  const part = readPart(Object.fromEntries(["manufacturer", "model", "partNumber", "category"].map(field => [field, formText(form, field)])));
  return { p_id: id, p_revision: Number(revision), p_quantity: Number(quantity), p_availability: availability,
    p_condition: condition, p_currency: currency, p_price_minor: price, p_reviewed: true,
    p_publish: publish, p_publish_authorized: authorized,
    p_part: { manufacturer: part.manufacturer, model: part.model, partNumber: part.partNumber, category: part.category,
      attributes: specs(formText(form, "attributes")) } };
}
