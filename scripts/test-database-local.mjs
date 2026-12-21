
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { parsePublishedCatalogue } from "../src/database/catalogue.ts";
import { createCompatibilityEngine } from "../src/compatibility/engine.ts";
import { testConcurrentCommercialAcceptance } from "./test-commercial-quotation-concurrency.mjs";
import { testConcurrentInventoryEdits } from "./test-inventory-concurrency.mjs";
import { testConcurrentWorkspaceEdits } from "./test-workspace-concurrency.mjs";

const root = new URL("../", import.meta.url);
const tooling = new URL("artifacts/phase5b/runtime/", root);
const require = createRequire(tooling);
const postgres = require("postgres");
const password = (await readFile(new URL("pg-test-password", tooling), "utf8")).trim();
const localServer = { host: "127.0.0.1", port: 55432, user: "postgres", password, max: 1, onnotice: () => {} };
const admin = postgres({ ...localServer, database: "postgres" });
const migrationFolder = new URL("supabase/migrations/", root);

// Minimal local fixtures for roles and functions provided by Supabase in a full stack.
// Add the legacy defaults deliberately so the first migration must remove them.
const bootstrap = String.raw`
create schema auth;
create table auth.users (id uuid primary key);
grant usage on schema auth to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), ''))::jsonb
$$;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
`;

try {
  const [version] = await admin`show server_version`;
  if (!version.server_version.startsWith("17.")) throw new Error("This verification requires PostgreSQL 17.");
  console.log("Isolated PostgreSQL " + version.server_version);
  await admin.unsafe(
    "do $$ begin " +
    "if not exists (select from pg_roles where rolname='anon') then create role anon nologin; end if; " +
    "if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; " +
    "if not exists (select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if; " +
    "end $$"
  );
  const migrations = (await readdir(migrationFolder)).filter(name => /^\d+_.+\.sql$/.test(name)).sort();
  const tests = await readFile(new URL("supabase/tests/phase5b.test.sql", root), "utf8");
  const seed = await readFile(new URL("supabase/seed.sql", root), "utf8");
  let firstInventory;

  for (const run of [1, 2]) {
    const name = "partlink_phase5b_" + crypto.randomUUID().replaceAll("-", "");
    await admin`create database ${admin(name)}`;
    const database = postgres({ ...localServer, database: name });
    try {
      await database.unsafe(bootstrap).simple();
      await database.unsafe(await readFile(new URL("tests/fixtures/storage-bootstrap.sql", root), "utf8")).simple();
      for (const migration of migrations) {
        const sql = await readFile(new URL(migration, migrationFolder), "utf8");
        await database.begin(async transaction => { await transaction.unsafe(sql).simple(); });
      }
      const [permissions] = await database`select
        has_function_privilege('anon', 'public.reserve_marketplace_model_call(integer,integer)', 'EXECUTE') as anon,
        has_function_privilege('authenticated', 'public.reserve_marketplace_model_call(integer,integer)', 'EXECUTE') as authenticated`;
      if (permissions.anon || permissions.authenticated) throw new Error("Quota RPC must be restricted to service_role");
      const peers = postgres({ ...localServer, database: name, max: 5 });
      try {
        const reservations = await Promise.all(Array.from({ length: 5 }, () => peers.begin(async tx => {
          await tx`set local role service_role`;
          const [row] = await tx`select public.reserve_marketplace_model_call(3, 3) as reserved`;
          return row.reserved;
        })));
        if (reservations.filter(Boolean).length !== 3) throw new Error("Shared model quota did not enforce the cap concurrently");
      } finally { await peers.end(); }
      console.log("Shared model quota verified with 5 concurrent requests and 3 grants");
      const results = await database.unsafe(tests).simple();
      if (!results.some(result => Array.isArray(result) && result.some(row => Object.values(row).some(value =>
        typeof value === "string" && value.startsWith("ok 1 - Phase 5B"))))) throw new Error("SQL verification did not complete");
      const syncTests = await readFile(new URL("supabase/tests/phase5d.test.sql", root), "utf8");
      const syncResults = await database.unsafe(syncTests).simple();
      if (!syncResults.flat().some(row => row.result?.startsWith("ok 1 - Phase 5D"))) {
        throw new Error("Workspace synchronization SQL verification did not complete");
      }
      const importTests = await readFile(new URL("supabase/tests/phase9a.test.sql", root), "utf8");
      const importResults = await database.unsafe(importTests).simple();
      if (!importResults.flat().some(row => row.result?.startsWith("ok 1 - Phase 9A"))) {
        throw new Error("Private catalogue SQL verification did not complete");
      }
      const sourcingTests = await readFile(new URL("supabase/tests/phase9c.test.sql", root), "utf8");
      const sourcingResults = await database.unsafe(sourcingTests).simple();
      if (!sourcingResults.flat().some(row => row.result?.startsWith("ok 1 - Phase 9C"))) {
        throw new Error("Reverse sourcing SQL verification did not complete");
      }
      const supplierTests = await readFile(new URL("supabase/tests/phase12a.test.sql", root), "utf8");
      const supplierResults = await database.unsafe(supplierTests).simple();
      if (!supplierResults.flat().some(row => row.result?.startsWith("ok 1 - Phase 12A"))) {
        throw new Error("Supplier business profile SQL verification did not complete");
      }
      const inventoryTests = await readFile(new URL("supabase/tests/phase12b.test.sql", root), "utf8");
      const inventoryResults = await database.unsafe(inventoryTests).simple();
      if (!inventoryResults.flat().some(row => row.result?.startsWith("ok 1 - Phase 12B"))) {
        throw new Error("Inventory SQL verification did not complete");
      }
      const marketplaceTests = await readFile(new URL("supabase/tests/phase12c.test.sql", root), "utf8");
      const marketplaceResults = (await database.unsafe(marketplaceTests).simple()).flat();
      if (!marketplaceResults.some(row => row.result?.startsWith("ok 1 - Phase 12C"))) {
        throw new Error("Marketplace SQL verification did not complete");
      }
      console.log("Marketplace 3,000-offer benchmark, ten searches: " +
        marketplaceResults.find(row => row.marketplace_ten_searches_ms)?.marketplace_ten_searches_ms + " ms");
      const quotationTests = await readFile(new URL("supabase/tests/phase12d.test.sql", root), "utf8");
      const quotationResults = (await database.unsafe(quotationTests).simple()).flat();
      if (!quotationResults.some(row => row.result?.startsWith("ok 1 - Phase 12D"))) {
        throw new Error("Commercial quotation SQL verification did not complete");
      }
      const secondSession = postgres({ ...localServer, database: name });
      try {
        await testConcurrentWorkspaceEdits(database, secondSession);
        await testConcurrentInventoryEdits(database, secondSession);
        await testConcurrentCommercialAcceptance(database, secondSession);
        console.log("Commercial quotation and order checks passed, including concurrent limited stock, expiry and single deduction");
        console.log("Concurrent inventory writes: one save, one stale-revision error");
        console.log("Two sessions at revision 1: observed lock, one save, one conflict, final revision 2");
      } finally {
        await secondSession.end();
      }
      const snapshotRow = results.flat().find(row => row.evaluator_fixture);
      const fixture = parsePublishedCatalogue(snapshotRow?.evaluator_fixture);
      const engine = createCompatibilityEngine(fixture, { asOf: "2026-01-01", audience: "public" });
      if (engine.evaluate({ modelId: "model", partId: "part", configuration: { connector: "wide" } }).verdict !== "documented-compatible") {
        throw new Error("The SQL projection did not reproduce the documented fit in PartGraph");
      }
      if (engine.evaluate({ modelId: "model", partId: "part" }).verdict !== "conditional-compatibility") {
        throw new Error("The SQL projection did not preserve uncertainty in PartGraph");
      }
      const inventory = await database`
        select n.nspname as schema, c.relname as relation, pg_get_constraintdef(con.oid) as definition
        from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace
        where n.nspname in ('public','partlink_catalogue') order by 1,2,3
      `;
      const serialized = JSON.stringify(inventory);
      firstInventory ??= serialized;
      if (firstInventory !== serialized) throw new Error("Fresh schemas differ");

      if (run === 2) {
        await database.unsafe(
          "begin; set local partlink.allow_synthetic_seed = 'on';\n" + seed +
          "\ndo $$ begin " +
          "begin perform partlink_catalogue.publish_revision('synthetic-phase5b-v1'); " +
          "raise exception 'Synthetic data was publishable'; exception when check_violation then null; end; " +
          "if exists (select 1 from public.catalogue_releases) then raise exception 'Seed reached public catalogue'; end if; " +
          "end $$; rollback;"
        ).simple();
      }

      console.log("Fresh replay " + run + ": " + migrations.length + " migrations and SQL checks passed (" + name + ")");
      // Keep the isolated schema available for live introspection and type generation.
    } finally {
      await database.end();
    }
  }
} finally {
  await admin.end();
}
