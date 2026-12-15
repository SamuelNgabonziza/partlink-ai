import assert from "node:assert/strict";
import { test } from "node:test";
import { mappedRows, parseImport, localImportIntelligence } from "../src/catalogue/import-intelligence.ts";
import { previewCatalogSync, previewMappedCatalogue, suggestSupplierColumns } from "../src/catalogue/catalogsync-preview.ts";
import { context, offer, wireScenarios } from "./fixtures/catalogsync-v1.1.ts";

const preview = (input: unknown) => previewCatalogSync(JSON.stringify(input), context);
const ids = (values: readonly (string | null)[]) => values.map(value => value ?? "(missing)").sort();

test("CatalogSync V1.1 synthetic parity covers all 95 audited assertions across eight cases", async t => {
  let checks = 0;
  const equal = (actual: unknown, expected: unknown) => { checks++; assert.deepEqual(actual, expected); };
  for (const { name, input, expected } of wireScenarios) await t.test(name, () => {
    const { body } = preview(input);
    equal(body.processing_status, expected.status);
    equal(body.total_records_received, expected.total);
    equal(body.summary.valid, expected.valid);
    equal(body.summary.rejected, expected.rejected);
    equal(body.summary.duplicates, expected.duplicates);
    equal(body.summary.conflicting_records, expected.conflicts);
    equal(body.summary.price_variance_groups, expected.priceGroups);
    equal(body.human_review_required, expected.review);
    equal(typeof body.request_id === "string" && body.request_id.length > 0, true);
    equal(new Date(body.processing_timestamp).toISOString(), body.processing_timestamp);
    if (expected.error) equal(body.error?.code, expected.error);
    if (expected.rejectedIds) equal(ids(body.rejected_records.map(row => row.supplier_record_id)), ids(expected.rejectedIds));
    if (expected.conflictingIds) equal(ids(body.conflicting_records.flatMap(group => group.records.map(row => row.supplier_record_id))), ids(expected.conflictingIds));
    if (expected.duplicateIds) equal(ids(body.duplicate_candidates.map(row => row.supplier_record_id)), ids(expected.duplicateIds));
    if (name === "mixed catalogue") {
      const rows = body.valid_normalized_candidates;
      const display = rows.filter(row => row.part_number === "LAB-DISPLAY-1");
      const port = rows.find(row => row.supplier_record_id === "TRAIN-A-04");
      equal([...new Set(display.map(row => row.manufacturer))], ["Samsung"]);
      equal(display.map(row => row.currency).sort(), ["KES", "UGX", "USD"]);
      equal(rows.find(row => row.supplier_record_id === "TRAIN-B-05")?.specs, {});
      equal(port?.part_number, "LAB-PORT-3");
      equal(port?.original_part_number, "lab_port_3");
      equal(port?.price, 25000);
      equal(rows.every(row => row.compatibility_status === "not_assessed_partgraph_authoritative"), true);
    }
  });
  assert.equal(checks, 95);
});

test("wire preview preserves offer order, exact lineage, mixed currencies and original identifiers", () => {
  const records = [offer(), offer({ part_number: "lab_display_1" }), offer({ supplier_record_id: "TRAIN-B-02", currency: "USD", price: 21 })];
  const { body } = preview({ records });
  assert.equal(body.api_version, "catalogsync.v1.1");
  assert.deepEqual(body.valid_normalized_candidates.map(row => row.row_id), ["row-1", "row-3"]);
  assert.deepEqual(body.duplicate_candidates[0], { row_id: "row-2", record_index: 1, supplier_record_id: "TRAIN-A-01",
    duplicate_of_index: 0, duplicate_of_row_id: "row-1", duplicate_type: "exact" });
  assert.equal(body.normalization_collisions[0]?.rows[1]?.original_part_number, "lab_display_1");
  assert.deepEqual(body.price_variances[0]?.offers.map(row => [row.currency, row.price]), [["UGX", 85000], ["USD", 21]]);
  assert.deepEqual(preview({ records }).body, body);
  assert.ok(body.valid_normalized_candidates.every(row => row.synthetic));
  assert.ok(body.conflicting_records.length === 0);
});

test("typed spec differences block an entire wire group and missing details do not invent a value", () => {
  const compatibleForReview = [offer({ specs: { size: 6 } }), offer({ supplier_record_id: "TRAIN-B-07", specs: {} })];
  const other = offer({ supplier_record_id: "TRAIN-C-07", specs: { size: "6" }, price: 10000 });
  assert.equal(preview({ records: compatibleForReview }).body.summary.valid, 2);
  const { body } = preview({ records: [...compatibleForReview, other] });
  assert.deepEqual(body.conflicting_records[0]?.conflicting_fields, [{ field: "specs.size", values: [6, "6"] }]);
  assert.equal(body.summary.conflicting_records, 3);
  assert.equal(body.summary.valid, 0);
  assert.equal(body.price_variances.length, 0);
});

test("wire prices use checked half-up decimal rounding and reject unsafe or unrepresentable inputs", () => {
  const values = [offer({ part_number: "LAB-P-1", currency: "USD", price: "1.005" }),
    offer({ part_number: "LAB-P-2", currency: "KES", price: "1,000.125" }),
    offer({ part_number: "LAB-P-3", price: "10.5" }),
    offer({ price: "9,9.01" }), offer({ price: "999999999.99" }), offer({ price: "0.4" }),
    offer({ quantity: Number.MAX_SAFE_INTEGER + 1 }), offer({ quantity: 1_000_000 }), offer({ currency: "USD", price: "1e9" })];
  const { body } = preview({ records: values });
  assert.deepEqual(body.valid_normalized_candidates.map(row => [row.currency, row.price]), [["USD", 1.01], ["KES", 1000.13], ["UGX", 11]]);
  assert.ok(body.valid_normalized_candidates.every(row => row.normalization_flags.includes("price_rounded")));
  assert.deepEqual(body.rejected_records.map(row => row.reasons[0]), ["price_not_numeric", "price_out_of_range",
    "price_rounds_to_zero", "invalid_quantity", "invalid_quantity", "price_not_numeric"]);
  assert.equal(previewCatalogSync('{"records":[{"price":1e309}]}', context).body.summary.rejected, 1);
});

test("the wire contract bounds bytes, rejects hidden fields and spec key collisions, and limits records", () => {
  assert.equal(previewCatalogSync("[", context).httpStatus, 400);
  assert.equal(preview({ records: [], ignored: "x" }).body.error?.code, "malformed_payload");
  assert.equal(previewCatalogSync(`{"records":[],"source":{"a":"${"é".repeat(128_000)}"}}`, context).httpStatus, 413);
  assert.equal(preview({ records: Array.from({ length: 100 }, () => offer()) }).httpStatus, 200);
  assert.equal(preview({ records: Array.from({ length: 101 }, () => offer()) }).httpStatus, 413);
  const source = { member: "fixture-source-never-echoed" };
  const { body } = preview({ source, records: [offer({ specs: { "Type X": "A", type_x: "B" } }),
    offer({ specs: Object.fromEntries([["__proto__", false], ["constructor", "test"]]) }),
    offer({ hidden: { deep: { data: "never-return" } }, synthetic: "true" }), offer()] });
  assert.deepEqual(body.rejected_records.map(row => row.reasons), [["normalization_collision:specs.type_x"], ["invalid_spec_key"],
    ["unexpected_fields", "invalid_synthetic_marker"]]);
  assert.ok(!JSON.stringify(body).includes(source.member) && !JSON.stringify(body).includes("never-return"));
});

test("mapped previews preserve CatalogAI limits and group offers by saved identity without selecting one", () => {
  const header = "Manufacturer,Device model,Part number,Category,Connector,Price,Currency,Supplier,Offer ID";
  const grid = parseImport([header, "Lab,Test L5,LAB-A-1,display,,100,UGX,Training A,1",
    "Lab,Test L5,LAB_A_1,display,wide,2,USD,Training B,2", "Lab,Test L5,LAB_A_1,display,narrow,,EUR,Training C,3"].join("\n"), true, ",");
  const drafts = mappedRows(grid, localImportIntelligence.propose(grid).mapping);
  const result = previewMappedCatalogue(drafts, suggestSupplierColumns(grid.headings));
  assert.deepEqual(result.rows.map(row => row.supplier), ["Training A", "Training B", "Training C"]);
  assert.deepEqual(result.rows.map(row => row.part?.partNumber), ["LAB-A-1", "LAB_A_1", "LAB_A_1"]);
  assert.equal(result.rows[2]?.part?.currency, "EUR");
  assert.deepEqual(result.diagnostics.get("row-2"), { offerCount: 3, technical: ["specs.connector"], priceVariation: true, collision: true });
  assert.throws(() => previewMappedCatalogue(Array.from({ length: 51 }, () => drafts[0]!)), /50 rows/);
  assert.equal(previewMappedCatalogue(Array.from({ length: 50 }, () => drafts[0]!)).rows.length, 50);
  const withReferences = ["Training sheet one", "Training sheet two"].map(sourceReference => ({
    ...drafts[0]!, values: { ...drafts[0]!.values, sourceReference },
  }));
  assert.equal(previewMappedCatalogue(withReferences).diagnostics.get("row-2")?.offerCount, 2);
  assert.deepEqual(suggestSupplierColumns(["Supplier", "Vendor", "Offer ID"]), { name: undefined, reference: 2 });
});

test("invalid optional supplier annotations do not reject otherwise valid catalogue fields", () => {
  const grid = parseImport(["Maker,Model,Part,Category,Supplier,Offer ID",
    `Lab,Test L5,LAB-A-1,display,Training A,${"X".repeat(65)}`,
    `Lab,Test L5,,display,${"Y".repeat(121)},TRAIN-B`].join("\n"), true, ",");
  const drafts = mappedRows(grid, { manufacturer: 0, model: 1, partNumber: 2, category: 3 });
  const { rows } = previewMappedCatalogue(drafts, suggestSupplierColumns(grid.headings));
  assert.equal(rows[0]?.part?.partNumber, "LAB-A-1");
  assert.equal(rows[0]?.error, "");
  assert.equal(rows[0]?.supplier, "Training A");
  assert.equal(rows[0]?.reference, "");
  assert.deepEqual(rows[0]?.supplierIssues, [{ field: "reference", column: 5, limit: 64 }]);
  assert.equal(rows[1]?.part, null);
  assert.deepEqual(rows[1]?.supplierIssues, [{ field: "name", column: 4, limit: 120 }]);
});
