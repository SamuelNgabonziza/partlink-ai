// Independently authored synthetic rows. No n8n export or authentic supplier data is used.
export const context = { requestId: "local-fixture", processedAt: "2026-12-15T09:00:00.000Z" };

export function offer(overrides: Record<string, unknown> = {}) {
  return {
    supplier_record_id: "TRAIN-A-01", supplier_name: "Synthetic supplier A", manufacturer: "Samsung",
    component_name: "Training display", category: "screen", part_number: "LAB-DISPLAY-1", device_model: "Lab D1",
    quantity: 5, condition: "new", price: 85000, currency: "UGX", specs: { size_in: 6.6, panel: "training" },
    synthetic: true, ...overrides,
  };
}

const mixed = [
  offer(), offer(),
  offer({ supplier_record_id: "TRAIN-B-02", supplier_name: "Synthetic supplier B", manufacturer: "Samsung Electronics", price: "3,200", currency: "KES" }),
  offer({ supplier_record_id: "TRAIN-A-03", manufacturer: "Apple", part_number: "LAB-BAT-2", category: "battery", specs: { capacity_mah: 3110 } }),
  offer({ supplier_record_id: "TRAIN-B-03", manufacturer: "Apple Inc.", part_number: "LAB-BAT-2", category: "battery", specs: { capacity_mah: 3500 } }),
  offer({ supplier_record_id: "TRAIN-A-04", manufacturer: "Tecno Mobile", part_number: "lab_port_3", category: "charging flex", price: "25,000", specs: { connector: "training" } }),
  offer({ supplier_record_id: "TRAIN-BAD-01", part_number: "" }),
  offer({ supplier_record_id: "TRAIN-BAD-02", price: "unknown" }),
  offer({ supplier_record_id: "TRAIN-BAD-03", price: -5000 }),
  offer({ supplier_record_id: "TRAIN-BAD-04", currency: "XYZ" }),
  offer({ supplier_record_id: "TRAIN-B-05", manufacturer: "Infinix", part_number: "LAB-EMPTY-4", specs: undefined }),
  offer({ supplier_record_id: null }),
  offer({ supplier_record_id: "TRAIN-BAD-06", quantity: "several" }),
  offer({ supplier_record_id: "TRAIN-C-06", supplier_name: "Synthetic supplier C", price: 22, currency: "USD" }),
];

type Scenario = {
  name: string;
  input: unknown;
  expected: { status: string; total: number; valid: number; rejected: number; duplicates: number; conflicts: number;
    priceGroups: number; review: boolean; error?: string; rejectedIds?: string[]; conflictingIds?: string[]; duplicateIds?: string[] };
};
const empty = { status: "empty", total: 0, valid: 0, rejected: 0, duplicates: 0, conflicts: 0, priceGroups: 0, review: false };
export const wireScenarios: Scenario[] = [
  { name: "mixed catalogue", input: { records: mixed }, expected: {
    status: "completed_with_review", total: 14, valid: 5, rejected: 6, duplicates: 1, conflicts: 2, priceGroups: 1, review: true,
    rejectedIds: ["TRAIN-BAD-01", "TRAIN-BAD-02", "TRAIN-BAD-03", "TRAIN-BAD-04", "TRAIN-BAD-06", "(missing)"],
    conflictingIds: ["TRAIN-A-03", "TRAIN-B-03"], duplicateIds: ["TRAIN-A-01"],
  } },
  { name: "empty input", input: { records: [] }, expected: empty },
  { name: "malformed payload", input: { records: "wrong shape" }, expected: { ...empty, status: "rejected", review: true, error: "malformed_payload" } },
  { name: "malformed records", input: { records: [null, 42, "row", {}, []] }, expected: { ...empty, status: "completed_with_review", total: 5, rejected: 5, review: true } },
  { name: "batch over 100", input: { records: Array.from({ length: 101 }, () => offer()) }, expected: { ...empty, total: 101, status: "rejected", review: true, error: "batch_too_large" } },
  { name: "field and nesting limits", input: { records: [offer(),
    offer({ supplier_record_id: "TRAIN-LONG", component_name: "x".repeat(250) }),
    offer({ supplier_record_id: "TRAIN-DEEP", specs: { deep: { deeper: { deepest: 1 } } } }),
    offer({ supplier_record_id: "TRAIN-WIDE", ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`extra_${i}`, "x"])) }),
  ] }, expected: { ...empty, status: "completed_with_review", total: 4, valid: 1, rejected: 3, review: true, rejectedIds: ["TRAIN-LONG", "TRAIN-DEEP", "TRAIN-WIDE"] } },
  { name: "invalid request ID", input: { request_id: "x".repeat(80), records: [] }, expected: { ...empty, status: "rejected", review: true, error: "invalid_request_id" } },
  { name: "invalid source nesting", input: { source: { nested: { one: 1 } }, records: [] }, expected: { ...empty, status: "rejected", review: true, error: "invalid_source" } },
];
