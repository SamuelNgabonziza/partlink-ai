import { catalogSyncVersion, decodeCatalogSyncRequest, rowReference } from "./catalogsync-contract.ts";
import type { ReviewedOfferInput, RowReference, SpecValue } from "./catalogsync-contract.ts";
import { cleanText, maxImportRows, partKey, readPart } from "./import-contract.ts";
import type { DraftImport, PrivatePart } from "./import-contract.ts";

type ObservedPrice = { currency: string; value: string };
type Observation<T extends RowReference> = {
  row: T; identity: string; originalIdentity: string; fingerprint: string;
  fields: Record<string, SpecValue | null>; price: ObservedPrice | null;
};

function analyze<T extends RowReference>(observations: Observation<T>[]) {
  const groups = new Map<string, {
    all: Observation<T>[]; unique: Observation<T>[]; seen: Map<string, T>;
    originalIdentities: Set<string>; prices: Set<string>; values: Map<string, Set<SpecValue>>;
  }>();
  const duplicates: { row: T; first: T }[] = [];
  const unique: T[] = [];
  for (const item of observations) {
    let group = groups.get(item.identity);
    if (!group) {
      group = { all: [], unique: [], seen: new Map(), originalIdentities: new Set(), prices: new Set(), values: new Map() };
      groups.set(item.identity, group);
    }
    group.all.push(item);
    group.originalIdentities.add(item.originalIdentity);
    const first = group.seen.get(item.fingerprint);
    if (first) { duplicates.push({ row: item.row, first }); continue; }
    group.seen.set(item.fingerprint, item.row);
    group.unique.push(item);
    unique.push(item.row);
    if (item.price) group.prices.add(JSON.stringify([item.price.currency, item.price.value]));
    for (const [field, value] of Object.entries(item.fields)) {
      if (value === null) continue;
      const observed = group.values.get(field) ?? new Set<SpecValue>();
      observed.add(value);
      group.values.set(field, observed);
    }
  }
  return {
    unique, duplicates,
    groups: [...groups.values()].map(group => ({
      rows: group.unique.map(item => item.row), allRows: group.all.map(item => item.row),
      collision: group.originalIdentities.size > 1,
      fields: [...group.values].filter(([, values]) => values.size > 1).map(([field, values]) => ({ field, values: [...values] })),
      priceVariation: group.prices.size > 1,
    })),
  };
}

const makerAliases = new Map(Object.entries({
  samsung: "Samsung", "samsung electronics": "Samsung", apple: "Apple", "apple inc": "Apple",
  tecno: "Tecno", "tecno mobile": "Tecno", itel: "itel", "itel mobile": "itel", infinix: "Infinix",
  "infinix mobility": "Infinix", xiaomi: "Xiaomi", redmi: "Xiaomi", huawei: "Huawei", oppo: "Oppo", nokia: "Nokia",
}));
const categoryAliases = new Map(Object.entries({
  lcd: "Display Assembly", display: "Display Assembly", screen: "Display Assembly", "display assembly": "Display Assembly",
  battery: "Battery", "charging port": "Charging Port", "charging flex": "Charging Port", housing: "Housing",
  "back cover": "Housing", camera: "Camera", speaker: "Speaker",
}));
const conditionAliases = new Map(Object.entries({
  new: "new", "brand new": "new", refurb: "refurbished", refurbished: "refurbished",
  used: "used", "original pulled": "used", pulled: "used",
}));
const modelWords = new Map([["iphone", "iPhone"], ["ipad", "iPad"], ["usb-c", "USB-C"]]);
const abbreviations = new Set(["lcd", "oled", "usb", "nfc"]);
const aliasKey = (value: string) => value.toLowerCase().replace(/[.,]/g, "").trim();
const title = (value: string) => value.split(" ").map(word => {
  const key = word.toLowerCase();
  return modelWords.get(key) ?? (/\d/.test(word) || abbreviations.has(key) ? word.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1));
}).join(" ");
const originalKey = (part: string) => part.trim().toUpperCase();

function normalizeOffer(input: ReviewedOfferInput) {
  const { priceRounded, ...row } = input;
  const maker = makerAliases.get(aliasKey(input.manufacturer));
  const category = input.category && categoryAliases.get(aliasKey(input.category));
  const condition = input.condition && conditionAliases.get(aliasKey(input.condition));
  const flags: string[] = [];
  if (!maker) flags.push("manufacturer_not_in_alias_list");
  if (!category) flags.push(input.category ? "category_unmapped" : "category_missing");
  if (!condition) flags.push(input.condition ? "condition_unmapped" : "condition_missing");
  if (input.quantity === null) flags.push("quantity_missing");
  if (!Object.keys(input.specs).length) flags.push("no_specifications_supplied");
  if (priceRounded) flags.push("price_rounded");
  return {
    ...row, manufacturer: maker ?? title(input.manufacturer), component_name: title(input.component_name),
    part_number: input.part_number.toUpperCase().replace(/[\s_]+/g, "-").replace(/-+/g, "-"),
    category: category || (input.category ? title(input.category) : null),
    device_model: input.device_model ? title(input.device_model) : null, condition: condition || "unknown",
    normalization_flags: flags, compatibility_status: "not_assessed_partgraph_authoritative" as const,
  };
}

const errorMessages = {
  malformed_payload: "Provide a JSON object with a records array.",
  invalid_request_id: "Use a request identifier of up to 64 permitted characters.",
  invalid_source: "Source metadata must be a flat object with up to ten short scalar fields.",
  batch_too_large: "Use at most 100 records for the V1.1 wire preview.",
  payload_too_large: "Use no more than 256,000 bytes for the V1.1 wire preview.",
};

// This is a local contract-parity entry point, not an HTTP handler. The caller supplies clock and ID.
export function previewCatalogSync(json: string, context: { requestId: string; processedAt: string }) {
  const request = decodeCatalogSyncRequest(json, context.requestId);
  const result = analyze(request.rows.map(normalizeOffer).map(row => ({
    row, identity: JSON.stringify([row.manufacturer, row.part_number]), originalIdentity: originalKey(row.original_part_number),
    fingerprint: JSON.stringify([row.supplier_name, row.supplier_record_id, row.manufacturer, row.part_number, row.component_name,
      row.device_model, row.category, row.quantity, row.condition, row.price, row.currency, row.specs, row.synthetic]),
    fields: { category: row.category, device_model: row.device_model,
      ...Object.fromEntries(Object.entries(row.specs).map(([key, value]) => [`specs.${key}`, value])) },
    price: { currency: row.currency, value: String(row.price) },
  })));
  const conflicts = result.groups.filter(group => group.fields.length).map(group => ({
    manufacturer: group.rows[0]!.manufacturer, part_number: group.rows[0]!.part_number,
    conflict_type: "technical_specification", review_action: "manual_review_required", conflicting_fields: group.fields, records: group.rows,
  }));
  const conflicted = new Set(conflicts.flatMap(group => group.records.map(row => row.row_id)));
  const valid = result.unique.filter(row => !conflicted.has(row.row_id));
  const duplicates = result.duplicates.map(({ row, first }) => ({
    row_id: row.row_id, record_index: row.record_index, supplier_record_id: row.supplier_record_id,
    duplicate_of_index: first.record_index, duplicate_of_row_id: first.row_id, duplicate_type: "exact",
  }));
  const priceVariances = result.groups.filter(group => !group.fields.length && group.priceVariation).map(group => ({
    manufacturer: group.rows[0]!.manufacturer, part_number: group.rows[0]!.part_number,
    variance_type: "supplier_price_difference", note: "Amounts retain their currencies. No conversion or ranking was applied.",
    offers: group.rows.map(({ row_id, supplier_name, supplier_record_id, price, currency }) => ({ row_id, supplier_name, supplier_record_id, price, currency })),
  }));
  const collisions = result.groups.filter(group => group.collision).map(group => ({
    manufacturer: group.rows[0]!.manufacturer, part_number: group.rows[0]!.part_number,
    rows: group.allRows.map(({ row_id, record_index, original_part_number }) => ({ row_id, record_index, original_part_number })),
  }));
  const review = Boolean(request.error || request.rejected.length || conflicts.length || collisions.length);
  return {
    httpStatus: request.error === "batch_too_large" || request.error === "payload_too_large" ? 413 : request.error ? 400 : 200,
    body: {
      api_version: catalogSyncVersion, request_id: request.requestId,
      processing_status: request.error ? "rejected" : !request.total ? "empty" : review ? "completed_with_review" : "completed",
      error: request.error ? { code: request.error, message: errorMessages[request.error] } : null,
      total_records_received: request.total, processing_timestamp: context.processedAt, human_review_required: review,
      summary: { valid: valid.length, rejected: request.rejected.length, duplicates: duplicates.length,
        conflicting_records: conflicted.size, price_variance_groups: priceVariances.length },
      valid_normalized_candidates: valid, rejected_records: request.rejected, duplicate_candidates: duplicates,
      conflicting_records: conflicts, price_variances: priceVariances, normalization_collisions: collisions,
      compatibility_note: "PartGraph uses independently reviewed compatibility evidence.",
    },
  };
}

export type SupplierColumns = { name?: number | undefined; reference?: number | undefined };

export function suggestSupplierColumns(headings: readonly string[]): SupplierColumns {
  function match(aliases: string[]) {
    const matches = headings.flatMap((heading, index) => aliases.includes(heading.toLowerCase().trim().replace(/[\s_-]+/g, " ")) ? [index] : []);
    return matches.length === 1 ? matches[0] : undefined;
  }
  return { name: match(["supplier", "supplier name", "vendor", "vendor name"]),
    reference: match(["supplier record id", "supplier reference", "offer id", "vendor reference"]) };
}

type SupplierIssue = { field: keyof SupplierColumns; column: number; limit: number };
type MappedRow = RowReference & { line: number; part: PrivatePart | null; error: string; supplier: string; reference: string; supplierIssues: SupplierIssue[] };

export function previewMappedCatalogue(drafts: readonly DraftImport[], columns: SupplierColumns = {}) {
  if (drafts.length > maxImportRows) throw new Error("Use no more than 50 rows per import.");
  const rows: MappedRow[] = drafts.map(({ values, original }, index) => {
    const ref = { ...rowReference(index), line: original.line };
    const supplierIssues: SupplierIssue[] = [];
    function annotation(field: keyof SupplierColumns, limit: number) {
      const column = columns[field];
      if (column === undefined) return "";
      try { return cleanText(original.cells[column] ?? "", limit); }
      catch { supplierIssues.push({ field, column, limit }); return ""; }
    }
    const supplier = annotation("name", 120);
    const reference = annotation("reference", 64);
    try {
      const part = readPart(values);
      return { ...ref, part, supplier, reference, supplierIssues, error: "" };
    } catch (issue) {
      return { ...ref, part: null, supplier, reference, supplierIssues, error: issue instanceof Error ? issue.message : "Review the imported row." };
    }
  });
  const result = analyze(rows.flatMap(row => {
    if (!row.part) return [];
    const part = row.part;
    const price = part.price && part.currency ? { currency: part.currency, value: part.price.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "").replace(/^0+(?=\d)/, "") } : null;
    const raw = drafts[row.record_index]!.values;
    return [{
      row, identity: partKey(part), originalIdentity: JSON.stringify([raw.manufacturer, raw.model, raw.partNumber].map(originalKey)),
      fingerprint: JSON.stringify([row.supplier, row.reference, part.category, part.attributes, price, part.availability, part.sourceReference]),
      fields: { category: part.category, ...Object.fromEntries(Object.entries(part.attributes).map(([key, value]) => [`specs.${key}`, value])) }, price,
    }];
  }));
  const diagnostics = new Map<string, { offerCount: number; technical: string[]; priceVariation: boolean; collision: boolean; duplicateOfLine?: number }>();
  for (const group of result.groups) {
    const details = { offerCount: group.rows.length, technical: group.fields.map(item => item.field),
      priceVariation: group.priceVariation, collision: group.collision };
    for (const row of group.allRows) diagnostics.set(row.row_id, details);
  }
  for (const { row, first } of result.duplicates) {
    diagnostics.set(row.row_id, { ...diagnostics.get(row.row_id)!, duplicateOfLine: first.line });
  }
  return { rows, diagnostics };
}
