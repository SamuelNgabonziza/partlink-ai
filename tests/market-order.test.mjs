import assert from "node:assert/strict";
import test from "node:test";
import { availableOrderActions } from "../src/workflow/market-order.ts";

test("only buyers confirm receipt or completion", () => {
  const order = { state: "dispatched", terms: { fulfillment: "delivery" } };
  assert.deepEqual(availableOrderActions({ ...order, buyer: true }), ["receive"]);
  assert.deepEqual(availableOrderActions({ ...order, buyer: false }), []);
  assert.deepEqual(availableOrderActions({ ...order, buyer: true, state: "delivered" }), ["complete"]);
});

test("delivery and collection expose distinct handover actions", () => {
  const order = { state: "preparing", buyer: false, terms: { fulfillment: "delivery" } };
  assert.equal(availableOrderActions(order)[0], "dispatch");
  assert.equal(availableOrderActions({ ...order, terms: { fulfillment: "collection" } })[0], "ready");
  assert.equal(availableOrderActions({ ...order, state: "ready" })[0], "collect");
  assert.deepEqual(availableOrderActions({ ...order, state: "expired", buyer: true }), []);
});
