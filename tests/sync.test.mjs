import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { createSyncStore } from "../src/sync/client-store.ts";
import { readOperation, repairPayload } from "../src/sync/contracts.ts";
import { newRepair } from "../src/workflow/repair-draft.ts";
import { catalogue } from "../src/workflow/demo-catalogue.ts";

const modelId = "demo-arcfield-a14";
const payload = { version: 1, modelId };
const owner = "10000000-0000-0000-0000-000000000001";
const other = "20000000-0000-0000-0000-000000000002";
const original = new Map(["localStorage", "navigator", "fetch"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
let entries, cloud, requests, loseResponse;
function install(name, value) { Object.defineProperty(globalThis, name, { configurable: true, value }); }
beforeEach(() => {
  entries = new Map();
  cloud = new Map();
  requests = [];
  loseResponse = false;
  install("localStorage", { get length() { return entries.size; }, key: i => [...entries.keys()][i] ?? null,
    getItem: k => entries.get(k) ?? null, setItem: (k, v) => entries.set(k, v), removeItem: k => entries.delete(k) });
  install("navigator", { onLine: true });
  install("fetch", async (_url, options) => {
    const actor = options.headers["X-PartLink-Account"];
    if (options.method === "GET") return Response.json({ items: [...cloud.values()].filter(r => r.actor === actor && r.payload), next: null, unavailable: 0 });
    const op = JSON.parse(options.body);
    requests.push({ actor, op });
    const key = actor + "/" + op.kind + "/" + op.id;
    const previous = cloud.get(key);
    if (previous?.op === op.operationId) return Response.json({ status: "saved", record: previous });
    if ((previous?.revision ?? 0) !== op.base) return Response.json({ status: "conflict", record: previous }, { status: 409 });
    const record = { actor, op: op.operationId, kind: op.kind, record_id: op.id, revision: op.base + 1, payload: op.payload, updated_at: new Date().toISOString() };
    cloud.set(key, record);
    if (loseResponse) { loseResponse = false; throw new TypeError("Synthetic lost response"); }
    return Response.json({ status: "saved", record });
  });
});
afterEach(() => { for (const [name, descriptor] of original) {
  if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  else Reflect.deleteProperty(globalThis, name);
} });
const settle = () => new Promise(resolve => setImmediate(resolve));

test("sync copies only allowlisted identified fields, money, manual offer provenance and training catalogue IDs", () => {
  const draft = { ...newRepair(), modelId, configuration: { layout: "us", image: "private" }, location: "local-only", enquiry: "local-only",
    offers: [{ id: "offer", currency: "UGX", supplier: "Synthetic shop", unitCost: "200", transport: "0", note: "local-only", simulated: false }] };
  const job = { id: "repair", savedAt: "2026-11-29T09:00:00Z", revision: catalogue.revisionId, draft, rawImage: "local-only" };
  const data = repairPayload(job, true);
  assert.equal(JSON.stringify(data).includes("local-only"), false);
  assert.deepEqual(data.job.draft.configuration, { layout: "us" });
  assert.equal(data.hadEnquiry, true);
  assert.equal(data.job.draft.offers[0].simulated, false);
  assert.throws(() => repairPayload({ ...job, revision: "private-research" }));
  assert.throws(() => repairPayload({ ...job, draft: { ...draft, quote: { ...draft.quote, unitCost: "0.50" } } }));
  assert.throws(() => repairPayload({ ...job, draft: { ...draft, requirements: "private@example.invalid" } }));
  assert.throws(() => readOperation({ operationId: crypto.randomUUID(), kind: "device", id: "wrong", base: 0, payload }));
});

test("lost acknowledgement survives reload and retries the original operation exactly once on the cloud", async () => {
  const first = createSyncStore(owner);
  first.initialize();
  await settle();
  assert.equal(requests.length, 0);
  first.add("device", modelId, 0, payload);
  loseResponse = true;
  await first.flush();
  assert.equal(first.snapshot().queue.length, 1);
  first.stop();
  const second = createSyncStore(owner);
  second.initialize();
  await settle();
  assert.equal(requests.length, 1);
  await second.flush(true);
  assert.equal(second.snapshot().queue.length, 0);
  assert.equal(requests[0].op.operationId, requests[1].op.operationId);
  assert.equal([...cloud.values()][0].revision, 1);
  assert.equal(entries.size, 0);
});

test("locked accounts hide private edits and other accounts cannot resume their queue", async () => {
  const first = createSyncStore(owner);
  first.initialize();
  first.add("device", modelId, 0, payload);
  first.lock();
  await first.flush();
  assert.deepEqual(first.snapshot().records, {});
  assert.deepEqual(first.snapshot().queue, []);
  assert.throws(() => first.add("device", modelId, 0, payload));
  const second = createSyncStore(other);
  second.initialize();
  await settle();
  await second.flush(true);
  assert.deepEqual(requests, []);
  assert.deepEqual(second.snapshot().queue, []);
  const restored = createSyncStore(owner);
  restored.initialize();
  assert.equal(restored.snapshot().queue.length, 1);
  await restored.flush();
  assert.equal(requests[0].actor, owner);
});

test("stale delete conflicts and can only replace the newer version after a deliberate rebase", async () => {
  const a = createSyncStore(owner);
  a.initialize();
  await settle();
  a.add("device", modelId, 0, payload);
  await a.flush();
  a.add("device", modelId, 0, null);
  await a.flush();
  const [pending] = a.snapshot().queue;
  assert.equal(pending.status, "conflict");
  assert.equal([...cloud.values()][0].revision, 1);
  a.resolve(pending, true);
  await settle();
  assert.equal(a.snapshot().queue.length, 0);
  assert.equal([...cloud.values()][0].payload, null);
  assert.equal([...cloud.values()][0].revision, 2);
});

test("storage failure leaves guest data intact and prevents untracked saves", async () => {
  install("localStorage", { getItem() { throw new Error("Storage unavailable"); } });
  const store = createSyncStore(owner);
  store.initialize();
  assert.equal(store.snapshot().ready, false);
  assert.throws(() => store.add("device", modelId, 0, payload));
  await settle();
  assert.equal(requests.length, 0);
});

test("an acknowledgement arriving after logout cannot restore private UI or consume another account's work", async () => {
  const store = createSyncStore(owner);
  store.initialize();
  await settle();
  const op = store.add("device", modelId, 0, payload);
  let acknowledge;
  install("fetch", () => new Promise(resolve => { acknowledge = resolve; }));
  const pending = store.flush();
  store.lock();
  acknowledge(Response.json({ status: "saved", record: { kind: "device", record_id: modelId, revision: 1,
    updated_at: new Date().toISOString(), payload } }));
  await pending;
  assert.equal(store.snapshot().locked, true);
  assert.deepEqual(store.snapshot().records, {});
  assert.deepEqual(store.snapshot().queue, []);
  assert.ok([...entries.keys()].some(key => key.endsWith(op.operationId)));
});

test("automatic recovery requires the owner's device opt-in and preserves work while offline", async () => {
  const store = createSyncStore(owner);
  store.initialize();
  install("navigator", { onLine: false });
  store.setEnabled(true);
  store.add("device", modelId, 0, payload);
  await store.flush();
  store.stop();
  assert.equal(requests.length, 0);
  install("navigator", { onLine: true });
  const unconnected = createSyncStore(other);
  unconnected.initialize();
  await settle();
  assert.equal(unconnected.snapshot().enabled, false);
  assert.equal(requests.length, 0);
  const resumed = createSyncStore(owner);
  resumed.initialize();
  await settle();
  assert.equal(resumed.snapshot().enabled, true);
  assert.equal(resumed.snapshot().queue.length, 0);
  assert.equal(requests.length, 1);
});
