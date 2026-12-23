import assert from "node:assert/strict";
import { test } from "node:test";
import { assistantOutput } from "../src/assistant/contracts.ts";
import { configuredMarketplaceModel } from "../src/assistant/gemini-marketplace.ts";
import { guideMarketplace } from "../src/assistant/marketplace-guide.ts";
import { isMarketplaceQuestion, resolveMarketplaceFilters, validHighlights } from "../src/assistant/marketplace-service.ts";

const fixtures = [
  { listing_id: "10000000-0000-4000-8000-000000000001", supplier_id: "20000000-0000-4000-8000-000000000001",
    component_name: "Synthetic Digital Multimeter", manufacturer: "Synthetic test maker", model: "TEST-1", part_number: "TEST-1",
    supplier_name: "Synthetic public supplier", locality: "Kampala", country_code: "UG", condition: "new", availability: "in-stock",
    currency: "UGX", price_minor: 125_000, internal_cost: "private fixture cost", quantity: 7 },
];
const modelEnvelope = parts => Response.json({ candidates: [{ finishReason: "STOP", content: { role: "model", parts } }] });

test("official Gemini request loop carries a signed function call and only public facts into its explanation", async () => {
  const calls = [];
  const model = configuredMarketplaceModel({ PARTLINK_MARKETPLACE_GEMINI: "free-approved", GEMINI_API_KEY: "test-only" }, async (url, init) => {
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(init.headers["x-goog-api-key"], "test-only");
    const body = JSON.parse(init.body);
    calls.push(body);
    if (calls.length === 1) {
      assert.equal(body.toolConfig.functionCallingConfig.mode, "ANY");
      const input = JSON.parse(body.contents[0].parts[0].text);
      assert.equal(input.question, "Find me a digital multimeter under UGX 150,000.");
      assert.equal(input.previousPublicFilters, null);
      return modelEnvelope([{ functionCall: { name: "search_marketplace", args: { q: "digital multimeter", currency: "KES" }, id: "call-1" },
        thoughtSignature: "signature-from-test-model" }]);
    }
    assert.equal(body.toolConfig.functionCallingConfig.mode, "NONE");
    assert.equal(body.contents[1].parts[0].thoughtSignature, "signature-from-test-model");
    const response = body.contents[2].parts[0].functionResponse;
    assert.equal(response.id, "call-1");
    assert.deepEqual(response.response, { offers: [{ index: 0, priceMinor: 125_000, currency: "UGX", inStock: true, allowedReasons: ["within-budget", "reported-in-stock"] }], currency: "UGX", budget: "150000" });
    assert.equal(JSON.stringify(body).includes("private fixture"), false);
    assert.equal(JSON.stringify(body).includes("Synthetic public supplier"), false);
    return modelEnvelope([{ text: JSON.stringify({ highlights: [{ index: 0, reason: "within-budget" }], next: "none" }) }]);
  }, "controlled");
  let loads = 0;
  const result = await guideMarketplace({ message: "Find me a digital multimeter under UGX 150,000.", sharePublicMarketplaceQuestion: true },
    async query => { loads++; assert.equal(query.q, "digital multimeter"); assert.equal(query.max, 150000); assert.equal(query.currency, "UGX"); return fixtures; },
    AbortSignal.timeout(4500), model);
  assert.equal(loads, 1);
  assert.equal(result.marketplaceMode, "controlled");
  assert.equal(result.mode, "local");
  assert.equal(result.marketplace.highlights[0].reason, "within-budget");
  assert.equal(Object.hasOwn(result.marketplace.offers[0], "quantity"), false);
  assert.equal(assistantOutput.safeParse(result).success, true);
});

test("budget follow-ups retain the product, respect currency and show an honest empty result", async () => {
  const prior = { q: "digital multimeter", max: "150000", currency: "UGX" };
  assert.equal(isMarketplaceQuestion("What about below UGX 110,000?", prior), true);
  assert.equal(resolveMarketplaceFilters("What about USD?", prior).max, undefined);
  assert.equal(resolveMarketplaceFilters("UGX", { q: prior.q, max: "150000" }).max, "150000");
  assert.equal(isMarketplaceQuestion("How do I upload my inventory?", prior), false);
  assert.equal(isMarketplaceQuestion("Who supplies it, and how can I contact them?", prior), true);
  assert.equal(resolveMarketplaceFilters("Find me DIGITAL-001 on the marketplace.").q, "DIGITAL-001");
  const result = await guideMarketplace({ message: "What about below UGX 110,000?", marketplaceContext: prior },
    async query => { assert.equal(query.q, prior.q); assert.equal(query.max, 110000); return fixtures; }, AbortSignal.timeout(1000));
  assert.deepEqual(result.marketplace.offers, []);
  assert.match(result.summary, /No published offers/);
  assert.equal(result.marketplaceMode, "local");
});

test("consent, private context and invalid provider operations cannot trigger a write or leak account data", async () => {
  assert.equal(configuredMarketplaceModel({ get GEMINI_API_KEY() { throw new Error("read before enable"); } }), undefined);
  let requests = 0;
  const model = configuredMarketplaceModel({ PARTLINK_MARKETPLACE_GEMINI: "free-approved", GEMINI_API_KEY: "test-only" }, async () => {
    requests++;
    return modelEnvelope([{ functionCall: { name: "accept_offer", args: {} } }]);
  }, "controlled");
  for (const extras of [{ privatePartId: fixtures[0].listing_id }, { sharePublicMarketplaceQuestion: true, requestId: fixtures[0].listing_id },
    { sharePublicMarketplaceQuestion: true, marketplaceContext: { q: "customer name Alex" } },
    { sharePublicMarketplaceQuestion: true }]) {
    const result = await guideMarketplace({ message: "Find me a digital multimeter", ...extras }, async () => fixtures,
      AbortSignal.timeout(1200), model);
    assert.equal(result.marketplaceMode, "local");
    assert.equal(result.marketplace.offers.length, 1);
  }
  assert.equal(requests, 1);
  assert.deepEqual(validHighlights(fixtures, {}, [{ index: 7, reason: "reported-in-stock" }, { index: 0, reason: "lowest-returned-price" }]), []);
});

test("unsupported directories and a database outage are distinct from an empty search", async () => {
  const signal = AbortSignal.timeout(1000);
  const directory = await guideMarketplace({ message: "Find a technician near my location" }, async () => { throw Error("should not query"); }, signal);
  assert.match(directory.summary, /does not have a verified technician directory/);
  const result = await guideMarketplace({ message: "Find me a digital multimeter" }, async () => { throw Error("database unavailable"); }, signal);
  assert.match(result.summary, /could not be loaded/);
});

test("a throttled primary cools down and its verified secondary finishes the same turn within the shared cap", async () => {
  const requests = [];
  const model = configuredMarketplaceModel({
    PARTLINK_MARKETPLACE_GEMINI: "free-approved", PARTLINK_MARKETPLACE_GEMINI_SECONDARY: "gemini-3.1-flash-lite",
    PARTLINK_MARKETPLACE_GEMINI_DAILY_LIMIT: "3", GEMINI_API_KEY: "test-only",
  }, async (url, init) => {
    const primary = url.includes("gemini-3.5-flash-lite");
    requests.push(primary ? "primary" : "secondary");
    if (primary) return new Response(null, { status: 429, headers: { "Retry-After": "60" } });
    if (JSON.parse(init.body).toolConfig.functionCallingConfig.mode === "ANY") {
      return modelEnvelope([{ functionCall: { name: "search_marketplace", args: { q: "digital multimeter" } } }]);
    }
    return modelEnvelope([{ text: JSON.stringify({ highlights: [{ index: 0, reason: "reported-in-stock" }], next: "none" }) }]);
  });
  const search = async () => fixtures;
  const initial = await guideMarketplace({ message: "I need a digital multimeter.", sharePublicMarketplaceQuestion: true }, search, AbortSignal.timeout(2000), model);
  assert.equal(initial.marketplaceModelId, "gemini-3.1-flash-lite");
  const capped = await guideMarketplace({ message: "Which one would you recommend?", marketplaceContext: initial.marketplace.filters,
    sharePublicMarketplaceQuestion: true }, search, AbortSignal.timeout(2000), model);
  assert.equal(capped.marketplaceMode, "local");
  assert.deepEqual(requests, ["primary", "secondary", "secondary"]);
});

test("simultaneous identical public plans share one provider request", async () => {
  let calls = 0;
  const model = configuredMarketplaceModel({ PARTLINK_MARKETPLACE_GEMINI: "free-approved", GEMINI_API_KEY: "test-only" }, async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 10));
    return modelEnvelope([{ functionCall: { name: "search_marketplace", args: {} } }]);
  });
  const signal = AbortSignal.timeout(1000);
  const input = { question: "What products are available?", prior: undefined };
  const plans = await Promise.all([model.plan(input, signal), model.plan(input, signal)]);
  assert.equal(calls, 1);
  assert.equal(plans[0].modelId, "gemini-3.5-flash-lite");
  assert.deepEqual(plans[0], plans[1]);
});

test("an up-to phrase does not enter the marketplace product search", async () => {
  const answer = await guideMarketplace({ message: "Find a digital multimeter for up to UGX 120,000." },
    async () => [], AbortSignal.timeout(1500));
  assert.equal(answer.marketplace.filters.q, "digital multimeter");
  assert.equal(answer.marketplace.filters.currency, "UGX");
  assert.equal(answer.marketplace.filters.max, "120000");
});

test("local guidance retains the product from an explicit marketplace search", async () => {
  const result = await guideMarketplace({ message: "Search the marketplace for a digital multimeter under UGX 145,000." },
    async query => { assert.equal(query.q, "digital multimeter"); assert.equal(query.max, 145000); return []; },
    AbortSignal.timeout(1000));
  assert.equal(result.marketplace.filters.q, "digital multimeter");
  assert.equal(result.marketplace.filters.currency, "UGX");
});

test("public conversation reuses the shared Gemini budget and rejects outside links", async () => {
  let reservations = 0;
  let attempts = 0;
  const model = configuredMarketplaceModel({ PARTLINK_MARKETPLACE_GEMINI: "free-approved", GEMINI_API_KEY: "test-only" },
    async (_url, init) => {
      const body = JSON.parse(init.body);
      const parsed = JSON.parse(body.contents[0].parts[0].text);
      assert.equal(parsed.question, "hey");
      assert.equal(parsed.guidance, "Say hello.");
      assert.equal(parsed.role, "guest");
      assert.ok(Array.isArray(parsed.partLinkPages));
      assert.equal(body.tools, undefined);
      return modelEnvelope([{ text: ++attempts === 1 ? "Hello! How can I help?" : "Visit https://example.org" }]);
    }, "controlled", undefined, async () => { reservations++; return true; });
  const signal = AbortSignal.timeout(1000);
  assert.deepEqual(await model.converse("hey", "Say hello.", signal),
    { text: "Hello! How can I help?", modelId: "gemini-3.5-flash-lite" });
  assert.equal(await model.converse("hi", "Say hello.", signal), null);
  assert.equal(reservations, 2);
});

test("equipment specification follow-ups keep the existing search and label general advice", async () => {
  const prior = { q: "digital multimeter", currency: "UGX", max: "105000" };
  assert.equal(isMarketplaceQuestion("What specifications should I look for?", prior), true);
  assert.equal(isMarketplaceQuestion("I need a resistor."), true);
  const answer = await guideMarketplace({ message: "What specifications should I look for?", marketplaceContext: prior },
    async query => { assert.equal(query.q, "digital multimeter"); return []; }, AbortSignal.timeout(1000));
  assert.deepEqual(answer.marketplace.filters.q, "digital multimeter");
  assert.match(answer.summary, /For general electronics work/);
});

test("an empty Gemini search uses one reservation and logs only bounded outcome metadata", async () => {
  const events = [];
  let reservations = 0;
  const model = configuredMarketplaceModel({ PARTLINK_MARKETPLACE_GEMINI: "free-approved", GEMINI_API_KEY: "test-only" },
    async () => modelEnvelope([{ functionCall: { name: "search_marketplace", args: { q: "digital multimeter" } } }]),
    "live", event => events.push(event), async () => { reservations++; return true; });
  const result = await guideMarketplace({ message: "Find a digital multimeter", sharePublicMarketplaceQuestion: true },
    async () => [], AbortSignal.timeout(1000), model);
  assert.equal(result.marketplaceMode, "gemini");
  assert.deepEqual(result.marketplace.offers, []);
  assert.equal(reservations, 1);
  assert.deepEqual(events, [{ model: "gemini-3.5-flash-lite", phase: "plan", status: 200, outcome: "response", functionCalled: true }]);
});
