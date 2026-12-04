import assert from "node:assert/strict";
import { test } from "node:test";
import { identifyCandidates } from "../src/workflow/identification.ts";
import { catalogue, evaluateDemoFit } from "../src/workflow/repair.ts";
import { repairIntentCases } from "./fixtures/repair-intent-cases.mjs";

test("learned repair intent recovers paraphrases and abstains on mixed and unsupported requests", () => {
  const results = repairIntentCases.map(([text, expected]) => ({ text, expected, actual: identifyCandidates(catalogue, text).category }));
  const supported = results.filter(row => row.expected !== null);
  assert(supported.filter(row => row.actual === row.expected).length >= 16);
  assert.deepEqual(results.filter(row => row.actual !== null && row.actual !== row.expected), []);

  for (const request of [
    "The cursor drifts and the spacebar jams during typing",
    "Letters repeat when I type and two finger gestures are ignored",
    "My external USB mouse pointer is stuck",
    "The USB mouse scroll wheel sticks",
  ]) assert.equal(identifyCandidates(catalogue, request).inferredCategory, null, request);
});

test("request routing preserves exact identifiers, user corrections, and the deterministic fit gate", () => {
  const request = "Arcfield A14 and Arcfield A14S, the pointer jerks when I slide a finger across the pad";
  const neutral = identifyCandidates(catalogue, request);
  const ranking = { enabled: true, preferredManufacturerId: "",
    corrections: { "demo-arcfield-a14|demo-arcfield-a14s": "demo-arcfield-a14s" } };
  const corrected = identifyCandidates(catalogue, request, { ranking });
  assert.equal(corrected.inferredCategory, "touchpad");
  assert.equal(neutral.models[0].id, "demo-arcfield-a14");
  assert.equal(corrected.models[0].id, "demo-arcfield-a14s");
  assert.deepEqual(corrected.parts, []);
  assert.equal(identifyCandidates(catalogue, request, { source: "ocr" }).inferredCategory, null);
  assert.equal(identifyCandidates(catalogue, "Arcfield A14, pointer drifts moving a finger, part AX-K14-101").inferredCategory, null);
  assert.deepEqual(identifyCandidates(catalogue, "Unknown ZX99: pointer jumps when I slide my finger").models, []);
  assert.equal(evaluateDemoFit({ modelId: neutral.models[0].id, partId: "" }).verdict, "insufficient-information");
  assert.equal(evaluateDemoFit({ modelId: neutral.models[0].id, partId: "demo-t201", configuration: { connector: "narrow" } }).verdict,
    "documented-mismatch");
});
