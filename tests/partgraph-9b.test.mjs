import assert from "node:assert/strict";
import { test } from "node:test";
import { demoCatalogue } from "../data/catalogue/demo.v1.ts";
import { createCompatibilityEngine } from "../src/compatibility/engine.ts";
import { createPartGraph } from "../src/compatibility/part-graph.ts";
import { demoHandoffLink, readDemoHandoff } from "../src/workflow/demo-handoff.ts";
import { heldOut, observed } from "./fixtures/partgraph-9b-evaluation.mjs";

const policy = { asOf: "2026-12-05", audience: "public" };
const modelId = "demo-arcfield-x16";
const componentId = "keyboard-assembly";

test("held-out synthetic PartGraph decisions preserve all six baseline verdicts", () => {
  const previous = createCompatibilityEngine(demoCatalogue, policy);
  const advanced = createPartGraph(demoCatalogue, policy);
  for (const scenario of heldOut) {
    const query = { modelId: scenario.modelId ?? modelId, partId: scenario.partId, configuration: scenario.configuration };
    const base = previous.evaluate(query);
    const result = advanced.assess(query, scenario.component ?? componentId);
    assert.equal(base.verdict, scenario.expected);
    assert.equal(result.decision.verdict, scenario.expected);
    const fits = result.alternatives.filter(item => item.fit.verdict === "documented-compatible");
    assert.deepEqual(fits.map(item => item.part.id), scenario.alternative ? [scenario.alternative] : []);
    for (const item of result.alternatives) assert.ok(!item.fit.evidence.some(row => row.disposition === "opposes"));
  }
  const total = heldOut.length;
  console.log(`Held-out decisions ${total}/${total} baseline and advanced; known-fit alternative sets ${total}/${total}; unsafe advanced recommendations 0.`);
});

test("the ranked first clarification separates revision alternatives before shared dimensions", () => {
  // A new ordering represents another publisher's attribute order without changing any evidence.
  const catalogue = { ...demoCatalogue, models: demoCatalogue.models.map(item => item.id === modelId
    ? { ...item, fields: [...item.fields].sort((a, b) => a.id === "width-mm" ? -1 : b.id === "width-mm" ? 1 : 0) }
    : item) };
  const advanced = createPartGraph(catalogue, policy);
  const query = { modelId, partId: "demo-x401", configuration: {} };
  const before = advanced.assess(query, componentId);
  assert.equal(before.fields[0].id, "width-mm"); // presentation order in the old flat form
  assert.equal(before.question?.field.id, "hardware-revision");
  assert.ok(before.question.distinguishes > 0);
  const target = advanced.assess({ ...query, configuration: { "hardware-revision": "B" } }, componentId);
  assert.equal(target.decision.verdict, "documented-mismatch");
  assert.deepEqual(target.alternatives.map(item => item.part.id), ["demo-x402"]);
  const widthOnly = advanced.assess({ ...query, configuration: { "width-mm": observed["width-mm"] } }, componentId);
  assert.equal(widthOnly.decision.verdict, "conditional-compatibility");
  assert.equal(widthOnly.alternatives.length + 1, 2);
  assert.notEqual(advanced.assess(query, componentId, ["hardware-revision"]).question?.field.id, "hardware-revision");
  console.log("First question with revision B: baseline leaves 2 candidates, advanced leaves 1. Fit still requires the other five observations.");
});

test("a pending positive does not make an explicitly opposed alternative recommendable", () => {
  const catalogue = { ...demoCatalogue,
    variants: [...demoCatalogue.variants,
      { id: "conflicting-x16", modelId, name: "Independent revision B exclusion", conditions: [{ fieldId: "hardware-revision", value: "B" }] }],
    assertions: [...demoCatalogue.assertions,
      { id: "explicit-x402-exclusion", variantId: "conflicting-x16", partId: "demo-x402", effect: "mismatch",
        outsideScope: "unknown", citations: [{ sourceId: "synthetic-spec", locator: "Regression fixture" }],
        verification: { status: "verified", verifiedOn: "2026-12-05" } }],
  };
  const previous = createCompatibilityEngine(catalogue, policy);
  const query = { modelId, partId: "demo-x401", configuration: { "hardware-revision": "B" } };
  assert.equal(previous.evaluate({ ...query, partId: "demo-x402" }).verdict, "conditional-compatibility");
  assert.deepEqual(createPartGraph(catalogue, policy).assess(query, componentId).alternatives, []);
  console.log("Adversarial evidence regression: legacy alternative rule exposes 1 explicitly opposed candidate; advanced rule exposes 0.");
});

test("simulated sourcing handoff requires an independently confirmed exact fit", () => {
  const link = demoHandoffLink(modelId, "demo-x402", observed);
  const query = Object.fromEntries(new URL(link, "https://example.test").searchParams);
  const draft = readDemoHandoff(query);
  assert.equal(draft?.partId, "demo-x402");
  assert.deepEqual(draft?.configuration, observed);
  assert.equal(readDemoHandoff({ ...query, "observation-voltage": "5 V" }), undefined);
  assert.equal(readDemoHandoff({ demoModel: modelId, demoPart: "demo-x402" }), undefined);
  assert.equal(readDemoHandoff({ ...query, demoPart: "private-record" }), undefined);
});
