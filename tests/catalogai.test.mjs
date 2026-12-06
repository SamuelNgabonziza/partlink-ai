import assert from "node:assert/strict";
import { test } from "node:test";
import { demoCatalogue } from "../data/catalogue/demo.v1.ts";
import { partKey, readImport, readPart, rowRelationship } from "../src/catalogue/import-contract.ts";
import { localImportIntelligence, mappedRows, parseImport } from "../src/catalogue/import-intelligence.ts";
import { evaluateImportedFit, evidenceForImport } from "../src/catalogue/import-evidence.ts";
import { extraction, retrieval } from "./fixtures/catalogai-evaluation.mjs";

function extract(example) {
  const grid = parseImport(example.input, true);
  const proposal = localImportIntelligence.propose(grid);
  return mappedRows(grid, proposal.mapping)[0];
}

test("CatalogAI measures extraction against the documented synthetic expected fields", () => {
  let correct = 0, fields = 0;
  for (const example of extraction) {
    const part = readPart(extract(example).values);
    for (const [field, expected] of Object.entries(example.expected)) {
      if (JSON.stringify(part[field]) === JSON.stringify(expected)) correct++;
      fields++;
    }
    assert.deepEqual(part, example.expected, example.dialect);
  }
  assert.equal(correct, fields);
  console.log(`CatalogAI extraction ${correct}/${fields} fields across ${extraction.length} lists`);
});

test("CatalogAI top-ranked retrieval gives a candidate or abstains for unfamiliar queries", () => {
  const parts = extraction.map(example => example.expected);
  let correct = 0;
  for (const [query, expected] of retrieval) {
    const first = localImportIntelligence.search(parts, query)[0]?.part.partNumber ?? null;
    if (first === expected) correct++;
    // The transposed model digits remain an abstention rather than a confident guess.
    assert.equal(first, query === "Sundial 81" ? null : expected, query);
  }
  assert.equal(correct, 7);
  console.log(`CatalogAI top-ranked retrieval and abstention ${correct}/${retrieval.length} queries`);
});

test("CatalogAI distinguishes duplicate identities, conflicting listings and distinct entries", () => {
  const part = extraction[0].expected;
  const cases = [
    [{ ...part, model: "Arcfield-A14", partNumber: "ax t14 201" }, "duplicate"],
    [{ ...part, attributes: { connector: "narrow" } }, "conflict"],
    [{ ...part, price: "1" }, "conflict"],
    [{ ...part, availability: "out of stock" }, "conflict"],
    [{ ...part, partNumber: "AX-T14-202" }, "distinct"],
    [{ ...part, model: "Arcfield A14S" }, "distinct"],
  ];
  for (const [candidate, expected] of cases) {
    const result = partKey(candidate) === partKey(part) ? rowRelationship(part, candidate) : "distinct";
    assert.equal(result, expected);
  }
  console.log(`CatalogAI duplicate and conflict classification ${cases.length}/${cases.length} cases`);
});

test("misaligned, oversized, ambiguous, unauthorized and incomplete inputs require review", () => {
  assert.throws(() => parseImport('A,B\n"unclosed,field', true, ","), /unclosed quote/);
  assert.throws(() => parseImport("A,B\n1,2\n3,4,5", true, ","), /different number/);
  assert.throws(() => parseImport("x".repeat(60001), true), /60,000/);
  const original = extract(extraction[0]);
  const batch = { source: "Fixture binder", rights: "synthetic", authorized: true, rows: [original] };
  assert.deepEqual(readImport(batch).parts[0].original, original.original);
  assert.throws(() => readImport({ ...batch, rights: "publish" }), /authorization/);
  assert.throws(() => readImport({ ...batch, authorized: false }), /authorization/);
  assert.throws(() => readImport({ ...batch, rows: [original, original] }), /duplicate/);
  assert.throws(() => readPart({ ...original.values, manufacturer: "" }), /required/);
  assert.throws(() => readPart({ ...original.values, configuration: "connector=narrow" }), /Conflicting/);
  const ambiguous = localImportIntelligence.propose(parseImport("Model,Model,MPN\nA14,A14-S,EX-1", true, ","));
  assert.equal(ambiguous.mapping.model, undefined);
  assert.ok(ambiguous.uncertain.includes("model"));
});

test("imported claims never select a fit value and PartGraph preserves independently reviewed conflicts", () => {
  const listing = extraction[0].expected;
  const approved = evidenceForImport(listing, demoCatalogue);
  assert.ok(approved);
  const date = "2026-12-05";
  assert.equal(evaluateImportedFit(approved, {}, date).verdict, "conditional-compatibility");
  assert.equal(evaluateImportedFit(approved, { connector: "wide" }, date).verdict, "documented-compatible");
  assert.equal(evaluateImportedFit(approved, { connector: "narrow" }, date).verdict, "documented-mismatch");
  const disputed = evidenceForImport({ ...listing, partNumber: "AX-T14-299" }, demoCatalogue);
  assert.ok(disputed);
  assert.equal(evaluateImportedFit(disputed, { connector: "wide" }, date).verdict, "conflicting-evidence");
  assert.equal(evidenceForImport({ ...listing, partNumber: "AX-T14-20I" }, demoCatalogue), null);
  assert.equal(evidenceForImport(extraction[1].expected, demoCatalogue), null);
});
