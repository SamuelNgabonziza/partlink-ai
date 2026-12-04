import assert from "node:assert/strict";
import { test } from "node:test";
import { repairPayload } from "../src/sync/contracts.ts";
import { identifyCandidates } from "../src/workflow/identification.ts";
import { defaultRanking, learnCorrection, readRanking } from "../src/workflow/part-adapt.ts";
import { catalogue, evaluateDemoFit, newRepair } from "../src/workflow/repair.ts";
import { emptyWorkspace, readWorkspace, writeWorkspace } from "../src/workflow/storage.ts";
import { rankSupplierOffers } from "../src/workflow/supplier-ranking.ts";

const model = "demo-arcfield-a14";
const alternate = "demo-arcfield-a14s";
const wide = "demo-t201";
const identify = (text, ranking) => identifyCandidates(catalogue, text, { source: "ocr", ranking });

test("OCR repairs bounded visual substitutions and separators in labelled identifiers", () => {
  const corrected = identify("ARCFIELD\nMODEL A14S-11O\nPART AX-T14-2O1");
  assert.equal(corrected.models[0].id, alternate);
  assert.equal(corrected.models[0].strength, "ocr-correction");
  assert.equal(corrected.partMatches[0].part.partNumber, "AX-T14-201");
  assert.equal(corrected.partMatches[0].method, "ocr-correction");
  assert.equal(corrected.ambiguous, true);
  assert.equal(corrected.needsReview, true);
  assert.equal(identify("P/N NWK13301").partMatches[0].method, "separator");
  assert.deepEqual(identifyCandidates(catalogue, "PART AX-T14-2O1").parts, []);
});

test("unknown labelled suffixes and repeated substitutions do not become known IDs", () => {
  const unknown = identify("ARCFIELD\nMODEL A14S-117\nPART AX-T14-207");
  assert.deepEqual(unknown.models, []);
  assert.deepEqual(unknown.parts, []);
  assert.deepEqual(identify("PART AX-TI4-2O1").parts, []);
  assert.deepEqual(identify("A serial-looking token AX-T14-2O1").parts, []);
  assert.equal(evaluateDemoFit({ modelId: model, partId: wide }).verdict, "conditional-compatibility");
});

test("local correction improves tied rankings on separate prompts, preserves stronger evidence, and can reset", () => {
  const enabled = { ...defaultRanking, enabled: true };
  const seed = "Arcfield A14 and Arcfield A14S";
  const first = identify(seed, enabled);
  const ids = first.models.map(item => item.id);
  assert.deepEqual(ids, [model, alternate]);
  assert.equal(learnCorrection(defaultRanking, ids, alternate), defaultRanking);
  const learned = learnCorrection(enabled, ids, alternate);
  const evaluation = ["Arcfield A14 compared with Arcfield A14S", "Keyboard for Arcfield A14S or Arcfield A14",
    "MODEL A14-100\nMODEL A14S-110", "Arcfield A14, Arcfield A14S, touchpad"];
  const hits = ranking => evaluation.filter(prompt => identify(prompt, ranking).models[0]?.id === alternate).length;
  assert.equal(hits(enabled), 0);
  assert.equal(hits(learned), evaluation.length);
  assert.equal(identify("MODEL A14-100\nA14S", learned).models[0].id, model);
  assert.equal(identify(seed, defaultRanking).models[0].id, model);
  const preferred = { ...enabled, preferredManufacturerId: "demo-northwind" };
  assert.equal(identify("Arcfield A14 and Northwind N13", preferred).models[0].id, "demo-northwind-n13");
});

test("ranking persists independently of history with allowlisted IDs and no raw queries", () => {
  let value;
  const storage = { getItem: () => value, setItem: (_key, text) => { value = text; } };
  const ranking = learnCorrection({ ...defaultRanking, enabled: true }, [model, alternate], alternate);
  writeWorkspace(storage, { ...emptyWorkspace, ranking: { ...ranking, rawQuery: "private text", corrections: {
    ...ranking.corrections, "raw label contents": alternate,
  } } });
  assert.equal(readWorkspace(storage).preferences.remember, false);
  assert.deepEqual(readWorkspace(storage).ranking, ranking);
  assert.doesNotMatch(value, /private text|raw label contents/);
  assert.equal(readRanking(catalogue, { ...ranking, enabled: false }), defaultRanking);
  writeWorkspace(storage, { ...emptyWorkspace, ranking: defaultRanking });
  assert.equal(readWorkspace(storage).ranking, undefined);
});

const draft = { ...newRepair("UGX", "touchpad"), modelId: model, partId: wide, configuration: { connector: "wide" }, quantity: "2" };
function offer(id, unitCost, overrides = {}, simulated = true) {
  return { id, supplier: id, unitCost, transport: "1000", note: "", currency: "UGX", simulated,
    details: { partId: wide, evidence: "label-reviewed", condition: "refurbished", availability: "reported", ...overrides } };
}

test("offer ranking blocks mismatch, conflict and unavailable rows ahead of price and segregates provenance", () => {
  const offers = [offer("wrong", "1000", { partId: "demo-t202" }), offer("unavailable", "1000", { availability: "unavailable" }),
    offer("weak", "6000", { evidence: "stated" }), offer("best", "9000"), offer("real", "500", {}, false),
    offer("conflict", "1000", { partId: "demo-t299" }), offer("more expensive", "10000"),
    offer("used", "8000", { condition: "used" })];
  const [recorded, simulated] = rankSupplierOffers({ ...draft, offers });
  assert.equal(recorded.simulated, false);
  assert.equal(recorded.entries[0].recommended, false);
  assert.equal(recorded.entries[0].part, undefined);
  assert.deepEqual(simulated.entries.slice(0, 4).map(row => row.offer.id), ["best", "more expensive", "used", "weak"]);
  assert.equal(simulated.entries[0].recommended, true);
  assert.equal(simulated.entries[0].total, 19000);
  for (const id of ["wrong", "unavailable", "conflict"]) assert.equal(simulated.entries.find(row => row.offer.id === id).usable, false);
  const unresolved = rankSupplierOffers({ ...draft, configuration: {}, offers: [offer("best", "9000")] })[0].entries[0];
  assert.equal(unresolved.recommended, false);
  assert.match(unresolved.reason, /provisional/);
});

test("workspace sync preserves safe structured offer fields and strips the real offer's fixture claims", () => {
  const note = "private offer note";
  const offers = [{ ...offer("training", "9000"), note }, { ...offer("real", "500", {}, false), note }];
  const synced = repairPayload({ id: "repair-demo", savedAt: "2026-12-04T12:00:00Z", revision: catalogue.revisionId,
    draft: { ...draft, offers, selectedOfferId: "training" } });
  assert.deepEqual(synced.job.draft.offers[0].details, offers[0].details);
  assert.equal(synced.job.draft.offers[1].details.partId, "");
  assert.equal(synced.job.draft.offers[1].details.evidence, "none");
  assert.equal(synced.job.draft.selectedOfferId, "training");
  assert.doesNotMatch(JSON.stringify(synced), /private offer note/);
});
