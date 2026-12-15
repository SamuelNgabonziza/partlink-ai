import { cleanText } from "./import-contract.ts";

export const catalogSyncVersion = "catalogsync.v1.1";
export const catalogSyncLimits = {
  bytes: 256_000, wireRows: 100, recordFields: 25, sourceFields: 10, specs: 30,
  specKey: 60, specValue: 200, sourceValue: 200, quantity: 999_999,
} as const;

const textLimits = {
  supplier_record_id: 64, supplier_name: 120, manufacturer: 80, component_name: 200,
  part_number: 64, category: 80, device_model: 120, condition: 40, currency: 8,
} as const;
const required = ["supplier_record_id", "supplier_name", "manufacturer", "component_name", "part_number"] as const;
const recordFields = new Set([...Object.keys(textLimits), "price", "quantity", "specs", "synthetic"]);
const requestFields = new Set(["request_id", "source", "records"]);
const requestIdPattern = /^[A-Za-z0-9._:-]{1,64}$/;
const safeKey = /^[a-z][a-z0-9_.-]*$/i;
const reserved = new Set(["__proto__", "constructor", "prototype"]);

export type CatalogSyncCurrency = "UGX" | "KES" | "USD";
export type SpecValue = string | number | boolean;
export type BatchError = "invalid_request_id" | "invalid_source" | "malformed_payload" | "batch_too_large" | "payload_too_large";
export type RowReference = { row_id: string; record_index: number };
export type ReviewedOfferInput = RowReference & {
  supplier_record_id: string; supplier_name: string; manufacturer: string; component_name: string;
  part_number: string; category: string | null; device_model: string | null; condition: string | null;
  quantity: number | null; price: number; currency: CatalogSyncCurrency; specs: Record<string, SpecValue>;
  original_manufacturer: string; original_part_number: string; synthetic: boolean; priceRounded: boolean;
};
export type RejectedOffer = RowReference & { supplier_record_id: string | null; reasons: string[] };
type DecodedRequest = {
  requestId: string; total: number; error: BatchError | null; rows: ReviewedOfferInput[]; rejected: RejectedOffer[];
};

export function rowReference(index: number): RowReference {
  return { row_id: `row-${index + 1}`, record_index: index };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  try { return cleanText(value, limit); }
  catch { return null; }
}

function currencyCode(value: unknown): CatalogSyncCurrency | null {
  const code = text(value, textLimits.currency)?.toUpperCase();
  return code === "UGX" || code === "KES" || code === "USD" ? code : null;
}

function priceValue(input: unknown, currency: CatalogSyncCurrency | null) {
  const raw = typeof input === "number" && Number.isFinite(input) ? String(input) : text(input, 32);
  if (!raw || !/^-?(?:\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?:\.\d{1,6})?$/.test(raw)) {
    return { reason: "price_not_numeric" } as const;
  }
  const [whole, fraction = ""] = raw.replaceAll(",", "").split(".");
  if (raw.startsWith("-") || !/[1-9]/.test(raw)) return { reason: "price_not_positive" } as const;
  // Compare integers in minor units. Nine whole digits and six fractional digits fit safely.
  const places = currency === "UGX" ? 0 : 2;
  const scale = 10 ** places;
  const minor = Number(whole) * scale + Number(fraction.slice(0, places).padEnd(places, "0")) +
    (Number(fraction[places]) >= 5 ? 1 : 0);
  if (!minor) return { reason: "price_rounds_to_zero" } as const;
  if (minor >= 1_000_000_000 * scale) return { reason: "price_out_of_range" } as const;
  return { price: minor / scale, rounded: /[1-9]/.test(fraction.slice(places)) };
}

function validKey(key: string) {
  return key.length <= catalogSyncLimits.specKey && safeKey.test(key) && !reserved.has(key.toLowerCase());
}

function specifications(input: unknown, reasons: string[]): Record<string, SpecValue> {
  const spec = new Map<string, SpecValue>();
  if (input === null || input === undefined) return {};
  if (!isObject(input)) { reasons.push("specs_not_an_object"); return {}; }
  const entries = Object.entries(input);
  if (entries.length > catalogSyncLimits.specs) { reasons.push("specs_too_many_keys"); return {}; }
  const usedKeys = new Set<string>();
  for (const [original, value] of entries) {
    const key = text(original, catalogSyncLimits.specKey)?.toLowerCase().replace(/\s+/g, "_");
    if (!key || !validKey(key)) { reasons.push("invalid_spec_key"); continue; }
    if (usedKeys.has(key)) { reasons.push(`normalization_collision:specs.${key}`); continue; }
    usedKeys.add(key);
    if (value === null || value === "") continue;
    const clean = typeof value === "string" ? text(value, catalogSyncLimits.specValue) : value;
    if (clean === "") continue;
    if (typeof clean === "string" || typeof clean === "boolean" || (typeof clean === "number" && Math.abs(clean) <= Number.MAX_SAFE_INTEGER)) {
      spec.set(key, clean);
    } else reasons.push(typeof value === "object" ? "specs_nested_not_allowed" : "invalid_spec_value");
  }
  // The validated keys make conversion safe and the lexical sort keeps fingerprints deterministic.
  return Object.fromEntries([...spec].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}

function readRow(input: unknown, index: number): ReviewedOfferInput | RejectedOffer {
  const ref = rowReference(index);
  if (!isObject(input)) return { ...ref, supplier_record_id: null, reasons: ["record_not_an_object"] };
  const reasons: string[] = [];
  const keys = Object.keys(input);
  if (keys.length > catalogSyncLimits.recordFields) reasons.push("too_many_fields");
  if (keys.some(key => !recordFields.has(key))) reasons.push("unexpected_fields");

  const fields = {} as Record<keyof typeof textLimits, string | null>;
  for (const field of Object.keys(textLimits) as (keyof typeof textLimits)[]) {
    const value = input[field];
    const clean = text(value, textLimits[field]);
    fields[field] = clean || null;
    if (value !== undefined && value !== null && clean === null) reasons.push(`invalid_text:${field}`);
  }
  for (const field of required) if (!fields[field]) reasons.push(`missing_${field}`);
  if (fields.part_number && !/[\p{L}\p{N}]/u.test(fields.part_number)) reasons.push("invalid_part_number");

  const currency = currencyCode(input.currency);
  if (!currency) reasons.push(fields.currency ? "unsupported_currency" : "missing_currency");
  const money = priceValue(input.price, currency);
  if (input.price === undefined || input.price === null || input.price === "") reasons.push("missing_price");
  else if (money.reason) reasons.push(money.reason);

  let quantity = null;
  if (input.quantity !== undefined && input.quantity !== null && input.quantity !== "") {
    quantity = typeof input.quantity === "string" && /^\s*\d{1,6}\s*$/.test(input.quantity) && input.quantity.length <= 16
      ? Number(input.quantity) : typeof input.quantity === "number" ? input.quantity : NaN;
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > catalogSyncLimits.quantity) reasons.push("invalid_quantity");
  }
  if (input.synthetic !== undefined && typeof input.synthetic !== "boolean") reasons.push("invalid_synthetic_marker");
  const specs = specifications(input.specs, reasons);

  if (reasons.length || !currency || money.price === undefined) {
    return { ...ref, supplier_record_id: fields.supplier_record_id, reasons: [...new Set(reasons)] };
  }
  return {
    ...ref, supplier_record_id: fields.supplier_record_id!, supplier_name: fields.supplier_name!,
    manufacturer: fields.manufacturer!, original_manufacturer: input.manufacturer as string,
    component_name: fields.component_name!, part_number: fields.part_number!, original_part_number: input.part_number as string,
    category: fields.category, device_model: fields.device_model, condition: fields.condition,
    quantity, price: money.price, currency, specs, synthetic: input.synthetic === true, priceRounded: money.rounded,
  };
}

function validSource(value: unknown) {
  if (value === undefined || value === null) return true;
  return isObject(value) && Object.keys(value).length <= catalogSyncLimits.sourceFields &&
    Object.entries(value).every(([key, item]) => validKey(key) && (item === null || typeof item === "boolean" ||
      (typeof item === "number" && Math.abs(item) <= Number.MAX_SAFE_INTEGER) || text(item, catalogSyncLimits.sourceValue) !== null));
}

// This boundary accepts JSON text only. Accepted values have at most four levels below the root
// (records, row, specs, scalar); unrecognized properties never pass into a preview.
export function decodeCatalogSyncRequest(json: string, fallbackId: string): DecodedRequest {
  const result: DecodedRequest = {
    requestId: requestIdPattern.test(fallbackId) ? fallbackId : "catalogsync-preview", total: 0, error: null, rows: [], rejected: [],
  };
  const reject = (error: BatchError): DecodedRequest => ({ ...result, error });
  if (json.length > catalogSyncLimits.bytes || new TextEncoder().encode(json).byteLength > catalogSyncLimits.bytes) {
    return reject("payload_too_large");
  }
  let input: unknown;
  try { input = JSON.parse(json); }
  catch { return reject("malformed_payload"); }
  if (!isObject(input) || Object.keys(input).some(key => !requestFields.has(key))) return reject("malformed_payload");
  if (input.request_id !== undefined && input.request_id !== null && input.request_id !== "") {
    if (typeof input.request_id !== "string" || !requestIdPattern.test(input.request_id)) return reject("invalid_request_id");
    result.requestId = input.request_id;
  }
  if (!validSource(input.source)) return reject("invalid_source");
  if (!Array.isArray(input.records)) return reject("malformed_payload");
  result.total = input.records.length;
  if (result.total > catalogSyncLimits.wireRows) return reject("batch_too_large");
  input.records.forEach((value, index) => {
    const row = readRow(value, index);
    if ("reasons" in row) result.rejected.push(row);
    else result.rows.push(row);
  });
  return result;
}
