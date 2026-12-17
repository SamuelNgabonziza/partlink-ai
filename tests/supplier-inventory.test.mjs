import assert from "node:assert/strict";
import { test } from "node:test";
import { readInventoryForm, readInventorySearch } from "../src/supplier/inventory.ts";

function form(changes = {}) {
  const data = new FormData();
  for (const [name, value] of Object.entries({
    id: "00000000-0000-4000-8000-000000001215", revision: "0", manufacturer: "Synthetic", model: "Fixture",
    partNumber: "INV-1", category: "keyboard", quantity: "2", condition: "new", availability: "in-stock",
    currency: "KES", price: "200.05", reviewed: "yes", visibility: "private", ...changes,
  })) data.set(name, value);
  return data;
}

test("stock form preserves minor units, reviewed specifications and private default", () => {
  const input = readInventoryForm(form({ attributes: "layout=US\nbacklight=Yes", owner_id: "wrong", verification_status: "verified" }));
  assert.equal(input.p_price_minor, 20005);
  assert.equal(input.p_currency, "KES");
  assert.equal(input.p_publish, false);
  assert.deepEqual(input.p_part.attributes, { layout: "us", backlight: "yes" });
  assert.equal(Object.hasOwn(input, "owner_id"), false);
});

test("stock form rejects invalid balances, unsupported prices and unsafe listing requests", () => {
  for (const input of [{ quantity: "-1" }, { quantity: "0" }, { price: "0" }, { price: "9000000000.01" },
    { currency: "USD", price: "1.001" }, { currency: "EUR" }, { visibility: "public" }, { reviewed: "" },
    { attributes: "layout=us\nlayout=uk" }, { revision: "x" }]) assert.throws(() => readInventoryForm(form(input)));
  assert.equal(readInventoryForm(form({ visibility: "public", publicationPermission: "yes" })).p_publish, true);
});

test("search normalization bounds filtering and pagination", () => {
  assert.deepEqual(readInventorySearch({ q: " INV ", stock: "low", page: "20000" }), { q: "INV", filter: "low", page: 10000 });
  assert.deepEqual(readInventorySearch({ stock: "constructor", page: "-2" }), { q: "", filter: "all", page: 1 });
});
