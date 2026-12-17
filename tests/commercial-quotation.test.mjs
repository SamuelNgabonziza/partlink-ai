import assert from "node:assert/strict";
import test from "node:test";
import { canAcceptCommercialQuote, currentQuote, readCommercialCommand } from "../src/workflow/commercial-quotation.ts";

function form(action, values) {
  const result = new FormData();
  for (const [key, value] of Object.entries({ action, requestId: "00000000-0000-4000-8000-000000000001",
    operationId: "00000000-0000-4000-8000-000000000002", version: "2", confirmed: "yes", ...values })) result.set(key, value);
  return result;
}

test("quotes use existing currency precision and enforce quantity and collection charges", () => {
  const inputs = { unitPrice: "12.34", deliveryCost: "1.09", quantity: "2", fulfillment: "delivery",
    note: "Ready in two days.", availability: "in-stock", validDays: "3" };
  const command = readCommercialCommand(form("quote", inputs), "KES");
  assert.equal(command.unitMinor, 1234);
  assert.equal(command.deliveryMinor, 109);
  assert.throws(() => readCommercialCommand(form("quote", inputs), "UGX"), /decimal places/);
  assert.throws(() => readCommercialCommand(form("quote", { ...inputs, quantity: "1000" }), "KES"), /quantity/);
  assert.throws(() => readCommercialCommand(form("quote", { ...inputs, fulfillment: "collection" }), "KES"), /delivery cost/);
});

test("counteroffers preserve free delivery and require consent and at least one change", () => {
  assert.equal(readCommercialCommand(form("counter", { deliveryCost: "0" }), "USD").deliveryMinor, 0);
  assert.throws(() => readCommercialCommand(form("counter", {}), "USD"), /at least one change/);
  assert.throws(() => readCommercialCommand(form("accept", { confirmed: "no" })), /confirm/);
  assert.throws(() => readCommercialCommand(form("decline", { note: "Contact hidden@example.invalid" })), /without contact/);
});

test("the visible acceptance option requires the current full quantity and accepted history selects the immutable snapshot", () => {
  const quote = { quoteVersion: 3, offeredQuantity: 2, reportedAvailability: "in-stock" };
  const request = { buyer: true, state: "quoted", quantity: 2, version: 3 };
  assert.equal(canAcceptCommercialQuote(request, quote), true);
  assert.equal(canAcceptCommercialQuote({ ...request, version: 4 }, quote), false);
  assert.equal(canAcceptCommercialQuote({ ...request, state: "expired" }, quote), false);
  assert.equal(canAcceptCommercialQuote(request, { ...quote, offeredQuantity: 1 }), false);
  assert.equal(currentQuote({ state: "accepted", events: [{ action: "quote", terms: {} }, { action: "accept", terms: quote }] }), quote);
});
