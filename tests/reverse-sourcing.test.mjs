import assert from "node:assert/strict";
import { test } from "node:test";
import { demoCatalogue } from "../data/catalogue/demo.v1.ts";
import { calculateQuote } from "../src/workflow/quotation.ts";
import { offerFieldsFor, quoteFromReply, rankSourcingOffers, readSourcingCommand, specLines, suggestSupplierParts } from "../src/workflow/reverse-sourcing.ts";

const context = { catalogue: demoCatalogue, date: "2026-12-05" };
const now = Date.parse("2026-12-05T12:00:00Z");
const request = { manufacturer: "Arcfield", device_model: "Arcfield A14", part_number: "AX-T14-201", component: "touchpad", training: true,
  specifications: { connector: "wide" }, quantity: 2, quote_currency: "KES", budget_minor: 30000 };
const offer = (number, fields = {}) => ({ offered_part: number, offered_manufacturer: "Arcfield", offered_specifications: {},
  condition: "new", availability: "in-stock", currency: "KES", expires_at: "2026-12-06T12:00:00Z", status: "active", response: "pending",
  unit_price_minor: 10000, transport_minor: 700, quantity: 3, delivery_days: 2, ...fields });

test("offer ranking puts reviewed fit ahead of cheaper unverified replies and blocks evidence and fulfillment failures", () => {
  const offers = [offer("AX-T14-202", { unit_price_minor: 1 }), offer("AX-T14-299", { unit_price_minor: 1 }),
    offer("AX-T14-201", { status: "withdrawn" }), offer("AX-T14-201", { expires_at: "2026-12-05T11:59:00Z" }),
    offer("AX-T14-201", { quantity: 1 }), offer("AX-T14-201", { availability: "out-of-stock" }),
    offer("AX-T14-201", { offered_specifications: { connector: "narrow" } }),
    offer("AX-T14-201", { currency: "UGX" }), offer("AX-NO-REF", { unit_price_minor: 2 }), offer("AX-T14-201")];
  const ranked = rankSourcingOffers(request, offers, context, now);
  assert.deepEqual(ranked.filter(row => row.canChoose).map(row => row.offer.offered_part), ["AX-T14-201", "AX-NO-REF"]);
  assert.equal(ranked[0].fit.decision.verdict, "documented-compatible");
  assert.equal(ranked[0].total, 20700);
  assert.equal(ranked.find(row => row.offer.offered_part === "AX-T14-299").fit.decision.verdict, "conflicting-evidence");
  assert.ok(!ranked.find(row => row.offer.offered_part === "AX-T14-202").canChoose);
  console.log("Synthetic ranking: 2/2 eligible offers ranked ahead of 8/8 blocked offers; reviewed fit ranked first.");
});

test("supplier catalogue matching separates synthetic and real lists and suppresses evidence exclusions", () => {
  const item = (partNumber, rights = "synthetic") => ({ manufacturer: "Arcfield", model: "Arcfield A14", category: "touchpad",
    partNumber, id: partNumber + rights, attributes: { connector: "wide" }, rights });
  const matches = suggestSupplierParts(request, [item("AX-T14-201"), item("AX-T14-202"), item("AX-T14-299"), item("AX-T14-201", "licensed")], "", context);
  assert.deepEqual(matches.map(row => row.part.id), ["AX-T14-201synthetic"]);
  assert.equal(matches[0].checks.confirmed, 1);
  console.log("Synthetic catalogue: 1 supported match from 4 candidates; excluded 2 contradicted records and 1 record from another data class.");
});

test("RepairIQ receives accepted quantity, delivery and exact minor units, with no eligible transfer after expiry", () => {
  const accepted = offer("AX-T14-201", { response: "accepted", unit_price_minor: 9010, transport_minor: 735 });
  assert.equal(rankSourcingOffers(request, [accepted], context, now)[0].canQuote, true);
  assert.equal(rankSourcingOffers(request, [accepted], context, now + 2 * 86400000)[0].canQuote, false);
  const draft = quoteFromReply(request, accepted);
  assert.deepEqual([draft.quantity, draft.quote.unitCost, draft.quote.transport], ["2", "90.10", "7.35"]);
  assert.equal(calculateQuote({ ...draft.quote, partsCharge: "225", labourCharge: "0" }, 2, draft.currency).sourcing, 18755);
});

test("commands require explicit confirmation and reject ambiguous specification entries", () => {
  const form = new FormData();
  form.set("action", "cancel");
  form.set("requestId", "90000000-0000-4000-8000-000000000101");
  assert.throws(() => readSourcingCommand(form), /confirm/i);
  form.set("confirmed", "yes");
  assert.equal(readSourcingCommand(form).action, "cancel");
  assert.deepEqual(specLines("connector=wide\nhardware revision=B"), { connector: "wide", "hardware-revision": "B" });
  assert.throws(() => specLines("connector=wide\nconnector=narrow"), /distinct/);
});

test("only requested technical values can appear in the supplier’s sharing choices", () => {
  const fields = offerFieldsFor({ ...request, specifications: { connector: "wide", "private-only": "not for sharing" } },
    { attributes: { connector: "wide", layout: "us", "private-only": "internal value" } });
  assert.deepEqual(fields, [{ field: "connector", value: "wide" }]);
  const form = new FormData();
  for (const [key, value] of Object.entries({ action: "submit", requestId: "90000000-0000-4000-8000-000000000101",
    confirmed: "yes", catalogueId: "90000000-0000-4000-8000-000000000121", quantity: "1", unitCost: "15", transport: "0",
    validDays: "7", availability: "unknown", condition: "used" })) form.set(key, value);
  assert.deepEqual(readSourcingCommand(form, "UGX").sharedFields, []);
  form.set("sharedField", "private-only");
  assert.throws(() => readSourcingCommand(form, "UGX"), /specifications/);
});
