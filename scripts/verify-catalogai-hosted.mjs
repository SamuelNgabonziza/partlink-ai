import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { demoCatalogue } from "../data/catalogue/demo.v1.ts";
import { localImportIntelligence, mappedRows, parseImport } from "../src/catalogue/import-intelligence.ts";
import { readImport } from "../src/catalogue/import-contract.ts";
import { evidenceForImport, evaluateImportedFit } from "../src/catalogue/import-evidence.ts";

const pwd = process.env.PARTLINK_CATALOGAI_DB;
const caPath = process.env.PARTLINK_CATALOGAI_CA;
delete process.env.PARTLINK_CATALOGAI_DB;
delete process.env.PARTLINK_CATALOGAI_CA;
assert.ok(pwd && caPath, "Use the masked Session Pooler prompt.");
const host = "aws-1-eu-west-1.pooler.supabase.com";
const require = createRequire(new URL("../artifacts/phase5b/runtime/", import.meta.url));
const sql = require("postgres")({ host, port: 5432, database: "postgres", username: "postgres.zfbetdpwvkszwslmcrgp",
  password: pwd, ssl: { rejectUnauthorized: true, ca: await readFile(caPath, "utf8"), servername: host },
  max: 1, connect_timeout: 10, onnotice: () => {} });
const before = [["20261128191441", "partlink_catalogue"], ["20261128191444", "partlink_accounts_and_repairs"],
  ["20261128191446", "partlink_sourcing"], ["20261129144446", "partlink_workspace_sync"]];
const after = [...before, ["20261205090000", "catalogai_private_imports"]];
const preflight = process.argv.includes("--preflight");
const [owner, other] = [randomUUID(), randomUUID()];
let stage = "history and target";

const reports = [];
function passed(message) { reports.push(message); }
function claims(user, anonymous = false) { return JSON.stringify({ sub: user, role: "authenticated", is_anonymous: anonymous }); }

try {
  await sql.begin("read only", async tx => {
    const [target] = await tx`select current_user as role, current_database() as name,
      to_regclass('public.catalogue_imports') is not null as present`;
    assert.deepEqual({ ...target }, { role: "postgres", name: "postgres", present: !preflight });
    const rows = await tx`select version, name from supabase_migrations.schema_migrations order by version`;
    assert.deepEqual(rows.map(({ version, name }) => [version, name]), preflight ? before : after);
  });
  passed(preflight ? "Session Pooler history contains the four reviewed versions and the CatalogAI table is absent."
    : "Hosted history contains the five expected versions, including CatalogAI.");
  if (!preflight) {
    stage = "schema, grants and row security";
    await sql.begin("read only", async tx => {
      const [table] = await tx`select relrowsecurity as rls from pg_class where oid = 'public.catalogue_imports'::regclass`;
      assert.equal(table?.rls, true);
      const policies = await tx`select policyname, cmd, roles::text as roles, qual, with_check
        from pg_policies where schemaname = 'public' and tablename = 'catalogue_imports' order by cmd`;
      assert.deepEqual(policies.map(row => [row.policyname, row.cmd, row.roles]), [
        ["catalogue_imports_owner_insert", "INSERT", "{authenticated}"], ["catalogue_imports_owner_select", "SELECT", "{authenticated}"],
      ]);
      for (const policy of policies) {
        assert.match(policy.qual ?? policy.with_check, /owner_id.*auth\.uid\(\)/s);
        assert.match(policy.qual ?? policy.with_check, /is_anonymous.*IS DISTINCT FROM 'true'/s);
      }
      const [grants] = await tx`select
        has_table_privilege('authenticated', 'public.catalogue_imports', 'SELECT') as owner_reads,
        has_column_privilege('authenticated', 'public.catalogue_imports', 'manufacturer', 'INSERT') as owner_inserts,
        has_column_privilege('authenticated', 'public.catalogue_imports', 'owner_id', 'INSERT') as owner_assignment,
        has_table_privilege('authenticated', 'public.catalogue_imports', 'UPDATE,DELETE') as owner_mutation,
        has_table_privilege('anon', 'public.catalogue_imports', 'SELECT') as guest_reads,
        has_any_column_privilege('anon', 'public.catalogue_imports', 'INSERT') as guest_inserts,
        has_table_privilege('service_role', 'public.catalogue_imports', 'SELECT') as service_reads,
        has_any_column_privilege('service_role', 'public.catalogue_imports', 'INSERT') as service_inserts,
        has_table_privilege('authenticated', 'public.catalogue_releases', 'INSERT,UPDATE,DELETE') as public_writes,
        has_function_privilege('authenticated', 'partlink_catalogue.publish_revision(text)', 'EXECUTE') as can_publish`;
      assert.deepEqual({ ...grants }, { owner_reads: true, owner_inserts: true, owner_assignment: false, owner_mutation: false,
        guest_reads: false, guest_inserts: false, service_reads: false, service_inserts: false, public_writes: false, can_publish: false });
      const indexes = await tx`select indexname from pg_indexes where schemaname = 'public' and tablename = 'catalogue_imports'`;
      assert.deepEqual(indexes.map(row => row.indexname).sort(), ["catalogue_imports_owner_identity", "catalogue_imports_owner_list", "catalogue_imports_pkey"]);
      const [fk] = await tx`select pg_get_constraintdef(oid) as definition from pg_constraint
        where conrelid = 'public.catalogue_imports'::regclass and contype = 'f'`;
      assert.match(fk?.definition, /FOREIGN KEY \(owner_id\) REFERENCES auth\.users\(id\) ON DELETE CASCADE/);
    });
    passed("RLS, owner policies, grants, ownership FK, three indexes and publication permissions matched the review.");

    stage = "rollback-only hosted import and app reasoning";
    const grid = parseImport("Manufacturer,Device model,Part number,Category,Connector\nArcfield,Arcfield A14,AX-T14-201,touchpad,wide\nArcfield,Arcfield A14,AX-T14-299,touchpad,wide\nArcfield,Arcfield A14,AX-NO-REF,touchpad,wide", true, ",");
    const draft = mappedRows(grid, localImportIntelligence.propose(grid).mapping);
    const { parts, source, rights } = readImport({ authorized: true, rights: "synthetic", source: "Synthetic migration verification", rows: draft });
    const rollback = new Error("finish controlled rollback");
    try {
      await sql.begin(async tx => {
        await tx`set local statement_timeout = '12s'`;
        await tx`insert into auth.users (id) values (${owner}), (${other})`;
        await tx`set local role authenticated`;
        await tx`select set_config('request.jwt.claims', ${claims(owner)}, true)`;
        const insert = (query, part, changes = {}) => query`insert into public.catalogue_imports
          (manufacturer, model, part_number, category, attributes, source_label, rights, original_row)
          values (${part.manufacturer}, ${part.model}, ${changes.number ?? part.partNumber}, ${part.category},
          ${query.json(changes.attributes ?? part.attributes)}, ${source}, ${changes.rights ?? rights},
          ${query.json(changes.original ?? part.original)}) returning id`;
        const ids = [];
        for (const part of parts) ids.push((await insert(tx, part))[0].id);
        const ownerRows = await tx`select owner_id, manufacturer, model, part_number as "partNumber", category, attributes,
          price, currency, availability, source_reference as "sourceReference", source_label as source, rights, original_row
          from public.catalogue_imports where id in ${tx(ids)}`;
        assert.equal(ownerRows.length, parts.length);
        assert.ok(ownerRows.every(row => row.owner_id === owner && row.rights === "synthetic"));
        assert.deepEqual(ownerRows.find(row => row.partNumber === parts[0].partNumber)?.original_row, parts[0].original);
        const bad = async (change, code) => assert.rejects(tx.savepoint(query => insert(query, parts[0], change)), { code });
        await bad({ number: "ax t14 201" }, "23505");
        await bad({ number: "AX-DEMO-INVALID", attributes: { connector: { label: "wide" } } }, "23514");
        await bad({ number: "AX-DEMO-INVALID", original: { line: 2, headings: ["Part"], cells: [12] } }, "23514");
        await bad({ number: "AX-DEMO-INVALID", rights: "publish" }, "23514");
        await assert.rejects(tx.savepoint(query => query`select partlink_catalogue.publish_revision('synthetic-verification')`), { code: "42501" });

        const resolve = input => evidenceForImport(localImportIntelligence.search(ownerRows, input)[0].part, demoCatalogue);
        const fit = resolve("AX-T14-201");
        assert.ok(fit);
        const verdict = (evidence, configuration) => evaluateImportedFit(evidence, configuration, "2026-12-05").verdict;
        assert.equal(verdict(fit, {}), "conditional-compatibility");
        assert.equal(verdict(fit, { connector: "wide" }), "documented-compatible");
        assert.equal(verdict(fit, { connector: "narrow" }), "documented-mismatch");
        assert.equal(verdict(resolve("AX-T14-299"), { connector: "wide" }), "conflicting-evidence");
        assert.equal(resolve("AX-NO-REF"), null);
        await tx`select set_config('request.jwt.claims', ${claims(other)}, true)`;
        assert.equal((await tx`select id from public.catalogue_imports where id in ${tx(ids)}`).length, 0);
        assert.equal((await insert(tx, parts[0])).length, 1);
        await tx`select set_config('request.jwt.claims', ${claims(other, true)}, true)`;
        assert.equal((await tx`select id from public.catalogue_imports where part_number = ${parts[0].partNumber}`).length, 0);
        await bad({ number: "AX-ANON-INVALID" }, "42501");
        await tx`set local role anon`;
        await assert.rejects(tx.savepoint(query => query`select id from public.catalogue_imports where id in ${query(ids)}`), { code: "42501" });
        throw rollback;
      });
    } catch (error) { if (error !== rollback) throw error; }
    passed("Hosted database accepted authorized imports, rejected malformed attributes and provenance, normalized duplicates and publication attempts, and isolated the two accounts and guests.");
    passed("PartVision found the controlled rows returned by hosted PostgreSQL. PartGraph verified conditional, compatible, mismatch, conflicting and absent evidence using synthetic fixtures.");
    stage = "independent cleanup check";
    const [cleanup] = await sql`select
      (select count(*)::int from auth.users where id in (${owner}, ${other})) as users,
      (select count(*)::int from public.catalogue_imports where owner_id in (${owner}, ${other})) as imports`;
    assert.deepEqual({ ...cleanup }, { users: 0, imports: 0 });
    passed("After rollback, zero temporary users and zero temporary imports remained. No login credentials were generated.");
  }
  for (const message of reports) console.log(message);
} catch (error) {
  for (const message of reports) console.log(message);
  console.error("Hosted CatalogAI verification stopped during " + stage + " (" + (error.code ?? "check failed") + ").");
  process.exitCode = 1;
} finally { await sql.end({ timeout: 5 }); }
