
import { test } from "node:test";
import assert from "node:assert/strict";
import { createCatalogueRepository, parsePublishedCatalogue } from "../src/database/catalogue.ts";

const key = "sb_publishable_local_fixture";
const origin = "https://catalogue.example.invalid";
const project = (body, status = 200) => createCatalogueRepository(origin, key, async (url, options) => {
  assert.equal(url.pathname, "/rest/v1/catalogue_releases");
  assert.equal(url.searchParams.get("retired_at"), "is.null");
  assert.equal(url.searchParams.get("limit"), "2");
  assert.equal(options.cache, "no-store");
  assert.equal(options.redirect, "error");
  assert.equal(options.headers.apikey, key);
  return new Response(JSON.stringify(body), { status });
});

const snapshot = {
  schemaVersion: 1, revisionId: "fixture-v1",
  revisions: [{ id: "fixture-v1", date: "2026-01-01", summary: "Synthetic transport test" }],
  manufacturers: [], families: [], models: [], variants: [], components: [], parts: [], sources: [], assertions: [],
};

test("loads only the active approved snapshot and handles empty or unavailable catalogues", async () => {
  assert.deepEqual(await project([{ revision_id: "fixture-v1", snapshot }]).getCurrent(), { status: "ready", catalogue: snapshot });
  assert.deepEqual(await project([]).getCurrent(), { status: "empty" });
  assert.deepEqual(await project({}, 503).getCurrent(), { status: "unavailable" });
});

test("rejects mismatched releases, malformed snapshots and held evidence", async () => {
  assert.deepEqual(await project([{ revision_id: "other", snapshot }]).getCurrent(), { status: "invalid" });
  assert.deepEqual(await project([{ revision_id: "fixture-v1", snapshot: { ...snapshot, models: null } }]).getCurrent(), { status: "invalid" });
  assert.throws(() => parsePublishedCatalogue({ ...snapshot, sources: [{
    id: "private", publisher: "test", title: "test", edition: "1", url: "https://example.invalid", reuse: "local-only",
  }] }), /Invalid published catalogue/);
});

test("rejects non-publishable keys and passes on cancellation", async () => {
  assert.throws(() => createCatalogueRepository(origin, "invalid-key"), /publishable key/);
  const controller = new AbortController();
  controller.abort();
  const repository = createCatalogueRepository(origin, key, async (_url, { signal }) => { signal.throwIfAborted(); });
  assert.deepEqual(await repository.getCurrent(controller.signal), { status: "aborted" });
});

test("reports cancellation while reading the response body", async () => {
  const controller = new AbortController();
  const repository = createCatalogueRepository(origin, key, async () => new Response(new ReadableStream({
    pull(stream) {
      controller.abort();
      stream.error(controller.signal.reason);
    },
  })));
  assert.deepEqual(await repository.getCurrent(controller.signal), { status: "aborted" });
});
