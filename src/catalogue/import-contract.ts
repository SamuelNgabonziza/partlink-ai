export const importFields = ["manufacturer", "model", "partNumber", "category", "configuration", "connector", "layout", "price", "currency", "availability", "sourceReference"] as const;
export type ImportField = typeof importFields[number];
export const rights = ["synthetic", "original", "licensed", "permission"] as const;
export type ImportRights = typeof rights[number];
export const rightsLabels: Record<ImportRights, string> = {
  synthetic: "Synthetic demonstration data",
  original: "Created by me",
  licensed: "Licensed for this use",
  permission: "Source granted private-use permission",
};
export const maxImportRows = 50;
export const maxImportText = 60000;

export type ImportValues = Record<ImportField, string>;
export type OriginalRow = { line: number; headings: string[]; cells: string[] };
export type DraftImport = { values: ImportValues; original: OriginalRow };
export type PrivatePart = {
  manufacturer: string; model: string; partNumber: string; category: string;
  attributes: Record<string, string>; price: string | null; currency: string | null;
  availability: string | null; sourceReference: string | null;
};
export type ReviewedPart = PrivatePart & {
  id: string; source: string; rights: ImportRights; original: OriginalRow;
};
export type PrivatePartSummary = Omit<ReviewedPart, "original">;

export function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a catalogue object.");
  return value as Record<string, unknown>;
}

export function cleanText(value: unknown, limit: number): string {
  if (typeof value !== "string" || value.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw new Error("An imported field contains invalid characters or exceeds its length limit.");
  }
  const clean = value.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (clean.length > limit) throw new Error("An imported field exceeds its length limit after normalization.");
  return clean;
}

export function identifierKey(text: string) {
  return text.replace(/[A-Z]/g, char => char.toLowerCase()).replace(/[^a-z0-9]/g, "");
}

export function partKey(part: Pick<PrivatePart, "manufacturer" | "model" | "partNumber">) {
  return [part.manufacturer, part.model, part.partNumber].map(identifierKey).join("/");
}

function attributeDetails(text: string, connector: string, layout: string) {
  const values = new Map<string, string>();
  function put(key: string, value: string) {
    const field = key.trim().toLowerCase().replace(/\s+/g, "-");
    const content = value.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_-]{0,39}$/.test(field) || !content || content.length > 80) {
      throw new Error("Enter configuration as key=value pairs, for example connector=wide.");
    }
    if (values.has(field) && values.get(field) !== content) throw new Error("Conflicting configuration values for " + field + ".");
    values.set(field, content);
    if (values.size > 12) throw new Error("Use at most 12 configuration attributes.");
  }
  if (text) for (const pair of text.split(";")) {
    const [key, value, ...other] = pair.split("=");
    if (!key || !value || other.length) throw new Error("Separate configuration key=value pairs with semicolons.");
    put(key, value);
  }
  if (connector) put("connector", connector);
  if (layout) put("layout", layout);
  return Object.fromEntries([...values].sort(([a], [b]) => a.localeCompare(b)));
}

export function readPart(value: unknown): PrivatePart {
  const row = asObject(value);
  const v = Object.fromEntries(importFields.map(field => [
    field, cleanText(row[field] ?? "", field === "configuration" ? 640 : 160),
  ])) as ImportValues;
  if (![v.manufacturer, v.model, v.partNumber].every(text => identifierKey(text).length > 0)) {
    throw new Error("Manufacturer, device model and part number are required.");
  }
  if (!v.category) throw new Error("A component category is required.");
  const category = v.category.toLowerCase().replace(/\b(?:track\s?pad|touch\s+pad)\b/g, "touchpad")
    .replace(/\bkey\s+board\b/g, "keyboard");
  const amount = v.price.replace(/^(?:([A-Za-z]{3})\s+|\$)/, (original, currency) =>
    (currency?.toUpperCase() ?? "USD") === v.currency.toUpperCase() ? "" : original);
  const price = /^\d{1,3}(,\d{3})+(\.\d{1,4})?$/.test(amount) ? amount.replaceAll(",", "") : amount;
  const currency = v.currency.toUpperCase();
  if ((currency && !/^[A-Z]{3}$/.test(currency)) || (price && (!currency || !/^\d{1,9}(?:\.\d{1,4})?$/.test(price)))) {
    throw new Error("Review price and currency. Use a decimal amount and a three-letter currency code.");
  }
  const availability = v.availability.toLowerCase();
  const availabilityAliases: Record<string, string> = {
    available: "in stock", "in-stock": "in stock", "out-of-stock": "out of stock",
    unavailable: "out of stock", backordered: "backorder",
  };
  return {
    manufacturer: v.manufacturer, model: v.model, partNumber: v.partNumber.replace(/[‐‑‒–—−]/g, "-"),
    category, attributes: attributeDetails(v.configuration, v.connector, v.layout), price: price || null,
    currency: currency || null, availability: (Object.hasOwn(availabilityAliases, availability) ? availabilityAliases[availability] : availability) || null,
    sourceReference: v.sourceReference || null,
  };
}

function readOriginal(value: unknown): OriginalRow {
  const original = asObject(value);
  function columns(items: unknown) {
    if (!Array.isArray(items) || !items.length || items.length > 24 ||
        items.some(item => typeof item !== "string" || item.length > 640 || item.includes("\0"))) {
      throw new Error("The original import row is invalid.");
    }
    return items as string[];
  }
  const line = original.line;
  const headings = columns(original.headings);
  const cells = columns(original.cells);
  if (typeof line !== "number" || !Number.isInteger(line) || line < 1 || line > maxImportText || cells.length !== headings.length) {
    throw new Error("The original row and column references do not align.");
  }
  return { line, headings, cells };
}

export function readImport(value: unknown) {
  const input = asObject(value);
  const source = cleanText(input.source, 160);
  const permission = cleanText(input.rights, 24) as ImportRights;
  if (!source || !rights.includes(permission) || input.authorized !== true) {
    throw new Error("A source and explicit authorization to use the data privately are required.");
  }
  if (!Array.isArray(input.rows) || !input.rows.length || input.rows.length > maxImportRows) {
    throw new Error("Confirm between 1 and 50 reviewed rows.");
  }
  const seen = new Set<string>();
  const parts = input.rows.map(value => {
    const item = asObject(value);
    const part = readPart(item.values);
    const key = partKey(part);
    if (seen.has(key)) throw new Error("Resolve duplicate identities before saving.");
    seen.add(key);
    return { ...part, original: readOriginal(item.original) };
  });
  return { source, rights: permission, parts };
}

export function rowRelationship(first: PrivatePart, second: PrivatePart): "duplicate" | "conflict" {
  const left = [first.category, first.attributes, first.price, first.currency, first.availability];
  const right = [second.category, second.attributes, second.price, second.currency, second.availability];
  return JSON.stringify(left) === JSON.stringify(right) ? "duplicate" : "conflict";
}
