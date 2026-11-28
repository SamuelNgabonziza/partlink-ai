import assert from "node:assert/strict";
import { test } from "node:test";
import { identifyCandidates } from "../src/workflow/identification.ts";
import { buildEnquiry, catalogue, evaluateDemoFit, newRepair, shareableEnquiry } from "../src/workflow/repair.ts";
import { calculateQuote, landedCost, parseMoney, parseQuantity } from "../src/workflow/quotation.ts";
import { emptyWorkspace, readWorkspace, rememberDevice, saveRepair, workspaceKey, writeWorkspace } from "../src/workflow/storage.ts";

const demoModel = "demo-arcfield-a14";
const wide = "demo-t201";
const draft = { ...newRepair(), modelId: demoModel, partId: wide, componentId: "touchpad-assembly" };

test("free-text search resolves model, manufacturer, category and an exact part token", () => {
  const result = identifyCandidates(catalogue, "I need a Track Pad for ARCFIELD A14 with part AX–T14–201.");
  assert.deepEqual(result.models.map(item => item.id), [demoModel]);
  assert.deepEqual(result.mentionedManufacturerIds, ["demo-arcfield"]);
  assert.deepEqual(result.parts.map(part => part.id), [wide]);
  assert.equal(result.category, "touchpad");
});

test("short or similar identifiers never match inside longer identifiers", () => {
  assert.deepEqual(identifyCandidates(catalogue, "Arcfield A14S").models.map(item => item.id), ["demo-arcfield-a14s"]);
  assert.deepEqual(identifyCandidates(catalogue, "A140 or A14X").models, []);
  assert.deepEqual(identifyCandidates(catalogue, "Northwind A14").models, []);
  assert.deepEqual(identifyCandidates(catalogue, "AX-T14-2010").parts, []);
});

test("ambiguity retains both independent catalogue candidates", () => {
  const result = identifyCandidates(catalogue, "Arcfield A14 or Arcfield A14S");
  assert.equal(result.ambiguous, true);
  assert.equal(result.models.length, 2);
});

test("exact part query gives an explicitly unconfirmed model suggestion", () => {
  const result = identifyCandidates(catalogue, "AX-T14-201");
  assert.equal(result.models[0].strength, "part-cross-reference");
  assert.equal(result.parts[0].partNumber, "AX-T14-201");
});

test("unsupported text cannot introduce fabricated catalogue identifiers", () => {
  const result = identifyCandidates(catalogue, "FakeBrand Z99 with part 876543");
  assert.deepEqual(result.models, []);
  assert.deepEqual(result.parts, []);
});

test("fit never uses recognition output as an asserted configuration", () => {
  const suggestion = identifyCandidates(catalogue, "Arcfield A14 touchpad AX-T14-201 WIDE fits");
  const result = evaluateDemoFit({ modelId: suggestion.models[0].id, partId: suggestion.parts[0].id });
  assert.equal(result.verdict, "conditional-compatibility");
  assert.deepEqual(result.missingFields, ["connector"]);
});

test("all six verdicts can pass through the demo orchestration", () => {
  const outcomes = [
    [demoModel, wide, { connector: "wide" }, "documented-compatible"],
    [demoModel, wide, {}, "conditional-compatibility"],
    [demoModel, wide, { connector: "narrow" }, "documented-mismatch"],
    [demoModel, "demo-k102", {}, "insufficient-information"],
    [demoModel, "demo-t299", { connector: "wide" }, "conflicting-evidence"],
    ["uncatalogued", wide, {}, "unsupported-device"],
  ];
  for (const [modelId, partId, configuration, verdict] of outcomes) {
    assert.equal(evaluateDemoFit({ modelId, partId, configuration }).verdict, verdict);
  }
});

test("enquiry states the exact fixture part only once fit is documented", () => {
  assert.match(buildEnquiry(draft), /Exact part: please verify/);
  assert.match(buildEnquiry(draft), /Please clarify: Touchpad connector/);
  const confirmed = buildEnquiry({ ...draft, configuration: { connector: "wide" }, quantity: "2", location: "Kampala" });
  assert.match(confirmed, /^SIMULATED PARTLINK ENQUIRY/);
  assert.match(confirmed, /Documented fixture part: AX-T14-201/);
  assert.match(confirmed, /Quantity: 2/);
  assert.match(confirmed, /Preferred area: Kampala/);
  assert.match(shareableEnquiry("Edited text"), /^SIMULATED PARTLINK ENQUIRY/);
  assert.equal(shareableEnquiry(confirmed), confirmed);
  assert.throws(() => buildEnquiry({ ...draft, quantity: "0" }), /quantity/i);
});

const quote = { unitCost: "100000", transport: "10000", additional: "5000", labourCost: "20000", partsCharge: "240000", labourCharge: "40000" };

test("UGX quotation uses quantity, expenses, labour, revenue and exact gross profit", () => {
  const result = calculateQuote(quote, 2, "UGX");
  assert.equal(result.sourcing, 210000);
  assert.equal(result.cost, 235000);
  assert.equal(result.revenue, 280000);
  assert.equal(result.profit, 45000);
  assert.ok(Math.abs(result.margin - 16.07142857) < 0.000001);
});

test("zero revenue and negative gross profit stay explicit", () => {
  const result = calculateQuote({ ...quote, partsCharge: "0", labourCharge: "0" }, 1, "UGX");
  assert.equal(result.profit, -135000);
  assert.equal(result.margin, null);
  assert.ok(calculateQuote({ ...quote, partsCharge: "5000" }, 1, "UGX").margin < 0);
});

test("international currency arithmetic uses minor units without conversion", () => {
  assert.equal(parseMoney("12.04", "USD"), 1204);
  assert.equal(landedCost("10.10", "1.00", 3, "KES"), 3130);
});

test("invalid money, quantity, precision and overflow are rejected", () => {
  for (const bad of ["", "-1", "1e5", "1,200", "1.25", "9007199254740992"]) {
    assert.throws(() => parseMoney(bad, "UGX"));
  }
  for (const bad of ["0", "1.2", "1000", "-2"]) assert.throws(() => parseQuantity(bad));
  assert.throws(() => landedCost("9007199254740991", "0", 2, "UGX"), /large/);
  assert.throws(() => calculateQuote({ ...quote, partsCharge: "9007199254740991" }, 1, "UGX"), /large/);
});

function memoryStorage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

test("history is off by default and cannot save before opt-in", () => {
  const storage = memoryStorage();
  assert.deepEqual(readWorkspace(storage), emptyWorkspace);
  assert.strictEqual(rememberDevice(emptyWorkspace, demoModel), emptyWorkspace);
  assert.throws(() => saveRepair(emptyWorkspace, {}), /Enable local history/);
});

test("settings, jobs and confirmed device activity round-trip when opted in", () => {
  const storage = memoryStorage();
  const settings = { ...emptyWorkspace, preferences: { remember: true, currency: "UGX", category: "touchpad" } };
  const visited = rememberDevice(rememberDevice(settings, demoModel), demoModel);
  const job = { id: "job-1", draft, revision: catalogue.revisionId, savedAt: "2026-11-28T13:00:00.000Z" };
  const state = saveRepair(visited, job);
  writeWorkspace(storage, state);
  assert.deepEqual(readWorkspace(storage), state);
  assert.deepEqual(state.recent, [demoModel]);
  assert.equal(state.manufacturerCounts["demo-arcfield"], 2);
  assert.equal(saveRepair(state, job).jobs.length, 1);
  assert.doesNotMatch(storage.getItem(workspaceKey), /base64|data:image/);
});

test("turning off history drops stored jobs and activity but keeps defaults", () => {
  const storage = memoryStorage();
  const saved = { ...emptyWorkspace, recent: [demoModel], manufacturerCounts: { "demo-arcfield": 4 },
    preferences: { remember: false, currency: "KES", category: "touchpad" } };
  writeWorkspace(storage, saved);
  const state = readWorkspace(storage);
  assert.deepEqual(state.recent, []);
  assert.deepEqual(state.manufacturerCounts, {});
  assert.equal(state.preferences.currency, "KES");
  storage.removeItem(workspaceKey);
  assert.deepEqual(readWorkspace(storage), emptyWorkspace);
});

test("corrupt storage and invalid job data fail safely", () => {
  const storage = memoryStorage();
  storage.setItem(workspaceKey, "bad JSON");
  assert.throws(() => readWorkspace(storage), SyntaxError);
  const optedIn = { ...emptyWorkspace, preferences: { ...emptyWorkspace.preferences, remember: true } };
  assert.throws(() => saveRepair(optedIn, { draft: { ...draft, quote: {} } }), /invalid data/);
});
