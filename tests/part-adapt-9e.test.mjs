import assert from "node:assert/strict";
import { test } from "node:test";
import { discoverCatalogue } from "../src/assistant/services.ts";
import { identifyCandidates } from "../src/workflow/identification.ts";
import { defaultRanking, familiarRepair, learnCorrection, orderPersonalOffers, partSignal, readRanking, rememberFeedback } from "../src/workflow/part-adapt.ts";
import { assessDemoFit, catalogue } from "../src/workflow/repair.ts";

const a14 = "demo-arcfield-a14";
const a14s = "demo-arcfield-a14s";
const optIn = { ...defaultRanking, enabled: true };
const part = (kind, id, model = a14) => ({ kind, id, model });

const evaluation = [
  ["Keyboard for Arcfield A14S or Arcfield A14", a14s],
  ["MODEL: A14-100\nMODEL: A14S-110", a14s],
  ["A14 A14S touchpad label", a14s],
  ["Compare Arcfield A14 and Arcfield A14S", a14],
  ["Label options A14, A14S, or X16", a14s],
  ["MODEL: A14-100\nMODEL: A14S-110\nMODEL: X16-530", a14s],
  ["Touchpad for Arcfield A14", a14],
  ["Northwind N13 case label", "demo-northwind-n13"],
  ["Arcfield X16 keyboard", "demo-arcfield-x16"],
  ["Model from an unlisted device BC82712", undefined],
];

test("held-out synthetic identification measures recovery, ambiguity errors, cold start and ranking latency", () => {
  const training = identifyCandidates(catalogue, "A14 vs A14S");
  const legacy = learnCorrection(optIn, training.models.map(model => model.id), a14s);
  const ranking = rememberFeedback(legacy, { kind: "device", id: a14s });
  const score = ranking => evaluation.map(([query]) => identifyCandidates(catalogue, query, { ranking }).models[0]?.id);
  const cold = score();
  const baseline = score(legacy);
  const adapted = score(ranking);
  const correct = values => values.filter((value, i) => value === evaluation[i][1]).length;
  assert.deepEqual(score(optIn), cold);
  assert.deepEqual(score({ ...ranking, enabled: false }), cold);
  assert.equal(correct(cold), 5);
  assert.equal(correct(baseline), 7);
  assert.equal(correct(adapted), 9);
  assert.equal(adapted[3], a14s, "the contrary ambiguous case stays a documented limitation");

  for (let i = 0; i < 40; i++) { score(legacy); score(ranking); }
  const timing = [[], []];
  for (let i = 0; i < 100; i++) for (const index of [i % 2, 1 - i % 2]) {
    const start = performance.now();
    score(index ? ranking : legacy);
    timing[index].push((performance.now() - start) / evaluation.length);
  }
  const median = values => values.sort((a, b) => a - b)[49].toFixed(3);
  console.log("PartAdapt held-out identification " + correct(cold) + "/10 cold, " + correct(baseline) +
    "/10 previous correction-only, " + correct(adapted) + "/10 adaptive, errors " + (10 - correct(baseline)) +
    "/10 to " + (10 - correct(adapted)) + "/10. Warm median per lookup " + median(timing[0]) + " ms baseline, " + median(timing[1]) +
    " ms adaptive. Fixture profile " + Buffer.byteLength(JSON.stringify(ranking)) + " bytes.");
});

test("bounded feedback replaces past choices, rejects malformed data and only completed repairs create shortcuts", () => {
  const selected = rememberFeedback(optIn, part("selected", "demo-t201"));
  assert.equal(familiarRepair(catalogue, selected), undefined);
  const completed = rememberFeedback(selected, part("completed", "demo-t201"));
  assert.deepEqual(familiarRepair(catalogue, completed), { model: a14, componentId: "touchpad-assembly" });
  assert.equal(rememberFeedback(completed, part("selected", "demo-t201")), completed);
  assert.equal(rememberFeedback(defaultRanking, part("completed", "demo-t201")), defaultRanking);
  const rejected = rememberFeedback(completed, part("rejected", "demo-t201"));
  assert.equal(partSignal(rejected, a14, "demo-t201").score, -2);
  assert.equal(partSignal(rejected, a14s, "demo-t201").score, 0);
  const malformed = readRanking(catalogue, { ...completed, feedback: [...completed.feedback,
    part("completed", "unknown"), part("question", "freestyle"), { kind: "clicked", id: a14 }, { kind: "device", id: a14, note: "raw note" }],
  supplierId: "unknown", budget: { currency: "USD", minor: -10 } });
  assert.deepEqual(malformed.feedback, [part("completed", "demo-t201"), { kind: "device", id: a14 }]);
  assert.equal(malformed.supplierId, undefined);
  assert.equal(malformed.budget, undefined);
  assert.equal(readRanking(catalogue, { ...malformed, enabled: false }), defaultRanking);
});

test("component search applies confirmed feedback between peers, and compatibility/evidence stays identical", async () => {
  const ranking = [part("completed", "demo-t202"), part("rejected", "demo-t201")]
    .reduce(rememberFeedback, optIn);
  const lookup = { message: "Search Arcfield A14", modelId: a14 };
  const scope = { signal: AbortSignal.timeout(2000) };
  const baseline = await discoverCatalogue(lookup, scope);
  const adapted = await discoverCatalogue({ ...lookup, ranking }, scope);
  const orderedTouchpads = rows => rows.filter(row => ["demo-t201", "demo-t202"].includes(row.partId)).map(row => row.partId);
  assert.deepEqual(orderedTouchpads(baseline.rows), ["demo-t201", "demo-t202"]);
  assert.deepEqual(orderedTouchpads(adapted.rows), ["demo-t202", "demo-t201"]);
  assert.match(adapted.rows.find(row => row.partId === "demo-t202").personalization, /confirmed as completed/);
  const incomplete = { modelId: a14, partId: "demo-t299", configuration: {} };
  const originalOptions = assessDemoFit(incomplete, "touchpad-assembly").alternatives;
  const personalizedOptions = assessDemoFit(incomplete, "touchpad-assembly", [], { part: id => partSignal(ranking, a14, id).score }).alternatives;
  assert.deepEqual(originalOptions.map(row => row.part.id), ["demo-t201", "demo-t202"]);
  assert.deepEqual(personalizedOptions.map(row => row.part.id), ["demo-t202", "demo-t201"]);
  assert.ok(personalizedOptions.every(row => row.fit.verdict === "conditional-compatibility"));

  for (const connector of [undefined, "wide", "narrow"]) for (const partId of ["demo-t201", "demo-t202", "demo-t299"]) {
    const query = { modelId: a14, partId, configuration: connector ? { connector } : {} };
    const previous = assessDemoFit(query, "touchpad-assembly");
    const personalized = assessDemoFit(query, "touchpad-assembly", [], { part: id => id === "demo-t299" ? 999 : 0, question: () => true });
    assert.deepEqual(personalized.decision, previous.decision);
    assert.deepEqual(personalized.constraints, previous.constraints);
    assert.deepEqual(new Set(personalized.alternatives.map(row => row.part.id)), new Set(previous.alternatives.map(row => row.part.id)));
  }
  const x16 = { modelId: "demo-arcfield-x16", partId: "demo-x401", configuration: {} };
  assert.equal(assessDemoFit(x16, "keyboard-assembly", [], { question: id => id === "backlight" }).question.field.id, "hardware-revision");
  const tied = { ...x16, configuration: { "hardware-revision": "A" } };
  assert.equal(assessDemoFit(tied, "keyboard-assembly", [], { question: id => id === "backlight" }).question.personalized, true);
});

test("offer preferences rank eligible peers without granting access or lifting blocked offers", () => {
  const pref = { ...optIn, condition: "refurbished", budget: { currency: "UGX", minor: 20 }, supplierId: "chosen" };
  const row = (id, group, eligible, currency = "UGX") => ({ id, group, eligible, total: 15, condition: id === "baseline" ? "new" : "refurbished", currency, supplierId: id });
  const offers = [row("baseline", "fit", true), row("blocked", "ineligible", false), row("chosen", "fit", true), row("tie", "fit", true)];
  const scored = orderPersonalOffers(offers, pref);
  assert.deepEqual(scored.map(item => item.row.id), ["chosen", "blocked", "tie", "baseline"]);
  assert.match(scored[0].preference.reason, /Matches your preferred budget.*Preferred supplier/);
  assert.equal(scored[1].preference.reason, "");
  assert.doesNotMatch(orderPersonalOffers([row("foreign", "fit", true, "USD")], pref)[0].preference.reason, /budget/);
  assert.deepEqual(orderPersonalOffers(offers, defaultRanking).map(item => item.row.id), offers.map(r => r.id));
});
