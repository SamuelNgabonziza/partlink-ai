import assert from "node:assert/strict";
import test from "node:test";
import { marketplacePartLink, marketplaceSearch } from "../src/supplier/marketplace.ts";

test("marketplace applies minor units only in the selected currency", () => {
  const usd = marketplaceSearch({ currency: "USD", min: "2.15", max: "9.50", sort: "price-asc" });
  assert.equal(usd.issue, "");
  assert.equal(usd.query.min, 215);
  assert.equal(usd.query.max, 950);
  assert.equal(marketplaceSearch({ currency: "UGX", min: "2.15" }).issue, "Enter a valid price range for the selected currency.");
  assert.match(marketplaceSearch({ sort: "price-desc" }).issue, /Choose a currency/);
  assert.match(marketplaceSearch({ currency: "KES", min: "10", max: "9" }).issue, /no higher/);
});

test("marketplace bounds pagination, text and ambiguous URL inputs", () => {
  const filter = marketplaceSearch({ q: ["one", "two"], model: "A".repeat(180), page: "999", sort: "toString",
    condition: "unknown", supplier: "not a UUID" });
  assert.equal(filter.page, 200);
  assert.equal(filter.form.q, "");
  assert.equal(filter.form.model.length, 120);
  assert.equal(filter.form.sort, "relevant");
  assert.equal(filter.query.supplier, undefined);
  assert.match(filter.url("/supplier-offers", 2), /page=2/);
  assert.equal(marketplaceSearch({ part: "!!!" }).issue, "Enter a part number containing letters or digits.");
});

test("only scoped identifier discovery requests potential alternatives", () => {
  const url = new URL(marketplacePartLink({ manufacturer: "Synthetic Maker", part: "AB/123", model: "M1", category: "keyboard" }),
    "http://localhost");
  assert.equal(url.searchParams.get("part"), "AB/123");
  assert.equal(marketplaceSearch(Object.fromEntries(url.searchParams)).query.alternatives, "1");
  assert.equal(marketplaceSearch({ alternatives: "1", part: "AB/123" }).query.alternatives, undefined);
});
