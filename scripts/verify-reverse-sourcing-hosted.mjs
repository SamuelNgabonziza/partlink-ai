import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { demoCatalogue } from "../data/catalogue/demo.v1.ts";
import { localImportIntelligence } from "../src/catalogue/import-intelligence.ts";
import { calculateQuote } from "../src/workflow/quotation.ts";
import { quoteFromReply, rankSourcingOffers, sourcingHistoryEntries } from "../src/workflow/reverse-sourcing.ts";

const password = process.env.PARTLINK_SOURCING_DB_PASSWORD;
const caPath = process.env.PARTLINK_SOURCING_CA;
delete process.env.PARTLINK_SOURCING_DB_PASSWORD;
delete process.env.PARTLINK_SOURCING_CA;
assert.ok(password && caPath, "Use the masked Session Pooler prompt.");
const host = "aws-1-eu-west-1.pooler.supabase.com";
const require = createRequire(new URL("../artifacts/phase5b/runtime/", import.meta.url));
const sql = require("postgres")({ host, port: 5432, database: "postgres", username: "postgres.zfbetdpwvkszwslmcrgp",
  password, ssl: { rejectUnauthorized: true, ca: await readFile(caPath, "utf8"), servername: host },
  max: 1, connect_timeout: 10, onnotice: () => {} });
const previous = [["20261128191441", "partlink_catalogue"], ["20261128191444", "partlink_accounts_and_repairs"],
  ["20261128191446", "partlink_sourcing"], ["20261129144446", "partlink_workspace_sync"], ["20261205090000", "catalogai_private_imports"]];
const next = [...previous, ["20261205103000", "partlink_reverse_sourcing"]];
const preflight = process.argv.includes("--preflight");
const reports = [];
let stage = "target and migration history";
const [technician, supplier, alternate, trainingRequest, realPathRequest] = Array.from({ length: 5 }, () => randomUUID());

async function verifySchema() {
  await sql.begin("read only", async tx => {
    const [target] = await tx`select current_user as role, current_database() as name,
      to_regclass('public.catalogue_imports') is not null as catalogue,
      to_regprocedure('public.manage_sourcing(jsonb)') is not null as sourcing`;
    assert.deepEqual({ ...target }, { role: "postgres", name: "postgres", catalogue: true, sourcing: !preflight });
    const history = await tx`select version, name from supabase_migrations.schema_migrations order by version`;
    assert.deepEqual(history.map(({ version, name }) => [version, name]), preflight ? previous : next);
    const tables = await tx`select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname in
      ('sourcing_requests','sourcing_participants','supplier_offers','supplier_profiles','account_roles','catalogue_imports','workspace_records')`;
    assert.equal(tables.length, 7);
    assert.ok(tables.every(row => row.relrowsecurity));
    if (preflight) return;

    stage = "RLS, function privileges and guards";
    const [privileges] = await tx`select
      has_function_privilege('authenticated','public.manage_sourcing(jsonb)','EXECUTE') as authenticated_rpc,
      has_function_privilege('anon','public.manage_sourcing(jsonb)','EXECUTE') as anonymous_rpc,
      has_function_privilege('service_role','public.manage_sourcing(jsonb)','EXECUTE') as service_rpc,
      has_function_privilege('authenticated','partlink_internal.sourcing_identity(text)','EXECUTE') as identity_helper,
      has_function_privilege('authenticated','partlink_internal.sourcing_has_exclusion(public.sourcing_requests,public.supplier_offers)','EXECUTE') as exclusion_helper,
      has_function_privilege('authenticated','partlink_internal.guard_collaboration_write()','EXECUTE') as write_guard,
      has_column_privilege('authenticated','public.supplier_offers','offered_specifications','UPDATE') as offer_terms_write,
      has_column_privilege('authenticated','public.sourcing_requests','collaboration','INSERT') as direct_collab_insert`;
    assert.deepEqual({ ...privileges }, { authenticated_rpc: true, anonymous_rpc: false, service_rpc: false,
      identity_helper: false, exclusion_helper: false, write_guard: false, offer_terms_write: false, direct_collab_insert: false });
    const [rpc] = await tx`select prosecdef, proconfig from pg_proc where oid = 'public.manage_sourcing(jsonb)'::regprocedure`;
    assert.equal(rpc.prosecdef, true);
    assert.ok(rpc.proconfig.includes('search_path=""'));
    const guards = await tx`select tgname from pg_trigger where not tgisinternal and tgenabled <> 'D'
      and tgfoid = 'partlink_internal.guard_collaboration_write()'::regprocedure order by tgname`;
    assert.deepEqual(guards.map(row => row.tgname), ["guard_collaboration_invitation", "guard_collaboration_offer", "guard_collaboration_request"]);
    const indexes = await tx`select indexname from pg_indexes where schemaname = 'public' and tablename = 'supplier_offers'
      and indexname in ('supplier_offers_one_accepted','supplier_offers_collaboration_supplier')`;
    assert.equal(indexes.length, 2);
  });
  reports.push(preflight ? "Verified the project identity and five existing migration entries. Reverse sourcing is absent."
    : "Verified the six expected hosted migrations, RLS, restricted function grants, empty search path, write guards and offer indexes.");
}

function priced(reply) {
  return { ...reply, unit_price_minor: Number(reply.unit_price_minor), transport_minor: Number(reply.transport_minor) };
}

async function verifyWorkflow() {
  const accounts = [technician, supplier, alternate];
  const requestIds = [trainingRequest, realPathRequest];
  const rolledBack = new Error("controlled sourcing transaction complete");
  try {
    await sql.begin(async tx => {
      await tx`set local statement_timeout = '12s'`;
      const deny = (operation, code = "42501") => assert.rejects(tx.savepoint(operation), { code });
      const role = id => tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: id, role: "authenticated", is_anonymous: false })}, true)`;
      const run = (action, requestId = trainingRequest, details = {}, client = tx) => client`select public.manage_sourcing(${client.json({ action, requestId, confirmed: true, ...details })})`;
      const replies = id => tx`select *, updated_at::text as version from public.supplier_offers where request_id = ${id} order by id`;
      const findRequest = id => tx`select * from public.sourcing_requests where id = ${id}`;
      const submit = (catalogueId, unitMinor, version = null, sharedFields = []) => ({ catalogueId, unitMinor, version, sharedFields,
        transportMinor: 5000, quantity: 2, validDays: 7, deliveryDays: 2, availability: "in-stock", condition: "new", evidenceNote: "Synthetic label review" });
      const listPart = async (manufacturer, model, partNumber, attributes, rights) => {
        const [entry] = await tx`insert into public.catalogue_imports (manufacturer,model,part_number,category,attributes,source_label,rights,original_row)
          values (${manufacturer},${model},${partNumber},'touchpad',${tx.json(attributes)},'Synthetic hosted verification',${rights},
          ${tx.json({ line: 2, headings: ["Part"], cells: [partNumber] })}) returning id`;
        return entry.id;
      };

      stage = "three rollback-only account identities";
      for (const [id, access, name] of [[technician,"technician","Synthetic technician"],[supplier,"supplier","Synthetic supplier"],[alternate,"supplier","Synthetic alternate"]]) {
        await tx`insert into auth.users (id) values (${id})`;
        await tx`insert into public.profiles (user_id, display_name) values (${id},${name})`;
        await tx`insert into public.account_roles (user_id, role) values (${id},${access})`;
        if (access === "supplier") await tx`insert into public.supplier_profiles (user_id,trading_name) values (${id},${name})`;
      }
      await tx`set local role authenticated`;
      await role(supplier);
      const wide = await listPart("Arcfield", "Arcfield A14", "AX-T14-201", { connector: "wide", "private-only": "Internal fixture value" }, "synthetic");
      const narrow = await listPart("Arcfield", "Arcfield A14", "AX-T14-202", {}, "synthetic");
      const realPath = await listPart("Fixtureworks", "Bench Q24", "Q24-TOUCHPAD", {}, "original");
      const catalogue = await tx`select manufacturer,model,part_number as "partNumber",category,attributes from public.catalogue_imports where owner_id = ${supplier}`;
      assert.equal(localImportIntelligence.search(catalogue, "AX-T14-201")[0].part.partNumber, "AX-T14-201");
      await role(alternate);
      assert.equal((await tx`select id from public.catalogue_imports where id = ${wide}`).length, 0);
      const alternatePart = await listPart("Arcfield", "Arcfield A14", "AX-T14-201", { connector: "wide" }, "synthetic");

      stage = "request and invitation ownership";
      await role(technician);
      const scope = { manufacturer: "Arcfield", model: "Arcfield  A14", partNumber: "AX-T14-201", component: "touchpad",
        quantity: 2, currency: "UGX", scope: "Synthetic controlled request", training: true,
        specifications: { connector: "wide", "private-only": "Expected to remain private" } };
      await run("create", trainingRequest, scope);
      assert.equal((await findRequest(trainingRequest))[0].status, "draft");
      await deny(query => query`update public.sourcing_requests set status = 'open' where id = ${trainingRequest}`);
      await role(supplier);
      assert.equal((await findRequest(trainingRequest)).length, 0);
      await deny(query => run("invite", trainingRequest, { supplierId: alternate }, query));
      await role(technician);
      await run("invite", trainingRequest, { supplierId: supplier });
      await role(alternate);
      assert.equal((await findRequest(trainingRequest)).length, 0);
      await deny(query => run("submit", trainingRequest, submit(alternatePart, 1), query));
      await role(supplier);
      assert.equal((await findRequest(trainingRequest))[0].status, "open");
      await deny(query => run("submit", trainingRequest, submit(alternatePart, 1), query), "23514");

      stage = "documented incompatibility and field consent";
      await run("submit", trainingRequest, submit(narrow, 1));
      let first = (await replies(trainingRequest))[0];
      await role(technician);
      const accept = reply => ({ offerId: reply.id, version: reply.version });
      await deny(query => run("accept", trainingRequest, accept(first), query), "23514");
      await role(supplier);
      await deny(query => run("submit", trainingRequest, submit(wide, 85000, "2020-01-01T00:00:00Z"), query), "23514");
      await run("submit", trainingRequest, submit(wide, 85000, first.version));
      first = (await replies(trainingRequest))[0];
      assert.deepEqual(first.offered_specifications, {});
      await deny(query => run("submit", trainingRequest, submit(wide, 85000, first.version, ["private-only"]), query), "23514");
      await run("submit", trainingRequest, submit(wide, 85000, first.version, ["connector"]));
      first = (await replies(trainingRequest))[0];
      assert.deepEqual(first.offered_specifications, { connector: "wide" });

      stage = "competing offer isolation and revocation";
      await role(technician);
      assert.equal((await tx`select id from public.catalogue_imports where id in (${wide},${narrow},${alternatePart})`).length, 0);
      assert.deepEqual((await replies(trainingRequest))[0].offered_specifications, { connector: "wide" });
      await run("invite", trainingRequest, { supplierId: alternate });
      await role(alternate);
      assert.equal((await replies(trainingRequest)).length, 0);
      await run("submit", trainingRequest, submit(alternatePart, 90000));
      const otherReply = (await replies(trainingRequest))[0];
      assert.equal(otherReply.supplier_id, alternate);
      await run("withdraw-offer", trainingRequest, { version: otherReply.version });
      assert.equal((await replies(trainingRequest))[0].status, "withdrawn");
      await role(technician);
      await run("revoke", trainingRequest, { supplierId: alternate });
      await role(alternate);
      assert.equal((await findRequest(trainingRequest)).length, 0);
      assert.equal((await replies(trainingRequest)).length, 0);
      await deny(query => run("submit", trainingRequest, submit(alternatePart, 90000, otherReply.version), query));
      await role(technician);
      const reviewed = { catalogue: demoCatalogue, date: "2026-12-05" };
      const request = (await findRequest(trainingRequest))[0];
      const ranked = rankSourcingOffers(request, (await replies(trainingRequest)).map(priced), reviewed);
      assert.equal(ranked[0].fit.decision.verdict, "documented-compatible");
      assert.deepEqual(ranked.map(row => row.canChoose), [true, false]);
      await run("accept", trainingRequest, accept(first));
      const acceptedRequest = (await findRequest(trainingRequest))[0];
      const accepted = (await replies(trainingRequest)).filter(row => row.response === "accepted").map(priced);
      assert.equal(acceptedRequest.status, "closed");
      assert.equal(accepted.length, 1);
      const draft = quoteFromReply(acceptedRequest, accepted[0]);
      assert.deepEqual([draft.quantity, draft.quote.unitCost, draft.quote.transport], ["2", "85000", "5000"]);
      assert.equal(calculateQuote({ ...draft.quote, partsCharge: "200000" }, 2, draft.currency).sourcing, 175000);
      assert.equal(sourcingHistoryEntries(accepted, [acceptedRequest])[0].sourcingMinor, 175000);

      stage = "real-component code path and persisted History readback";
      await run("create", realPathRequest, { ...scope, manufacturer: "Fixtureworks", model: "Bench Q24", partNumber: "Q24-TOUCHPAD",
        quantity: 1, training: false, specifications: {} });
      await run("invite", realPathRequest, { supplierId: supplier });
      await role(supplier);
      await run("submit", realPathRequest, { ...submit(realPath, 72000), transportMinor: 2500 });
      const proposed = (await replies(realPathRequest))[0];
      await role(technician);
      await run("accept", realPathRequest, accept(proposed));
      const saved = (await replies(realPathRequest)).filter(row => row.response === "accepted").map(priced);
      const history = sourcingHistoryEntries(saved, await findRequest(realPathRequest));
      assert.deepEqual(history, [{ requestId: realPathRequest, model: "Bench Q24", partNumber: "Q24-TOUCHPAD", currency: "UGX",
        sourcingMinor: 74500, training: false }]);
      await role(supplier);
      assert.equal((await tx`select id from public.supplier_offers where request_id = ${realPathRequest} and owner_id = ${supplier} and response = 'accepted'`).length, 0);

      stage = "existing workspace synchronization";
      await role(technician);
      const [synced] = await tx`select public.sync_workspace_record(${technician}, 'preferences', 'defaults', 0, ${randomUUID()},
        '{"version":1,"preferences":{"currency":"UGX","category":"touchpad","remember":false}}') as result`;
      assert.equal(synced.result.status, "saved");
      const [own] = await tx`select revision from public.workspace_records where owner_id = ${technician} and kind = 'preferences' and record_id = 'defaults'`;
      assert.equal(own.revision, 1);
      await role(alternate);
      assert.equal((await tx`select record_id from public.workspace_records where owner_id = ${technician}`).length, 0);
      throw rolledBack;
    });
  } catch (error) { if (error !== rolledBack) throw error; }

  reports.push("The three hosted account identities passed invitation delivery, offer revision, field consent, catalogue and offer isolation, withdrawal, revocation and documented mismatch rejection.");
  reports.push("Hosted readback supplied the app’s PartVision, PartGraph, RepairIQ and History logic. The synthetic accepted quote was UGX 175,000 and the real-component path reopened UGX 74,500. Workspace synchronization passed.");
  stage = "independent cleanup verification";
  const [residue] = await sql`select
    (select count(*)::int from auth.users where id = any(${accounts}::uuid[])) as users,
    (select count(*)::int from auth.sessions where user_id = any(${accounts}::uuid[])) as sessions,
    (select count(*)::int from public.catalogue_imports where owner_id = any(${accounts}::uuid[])) as imports,
    (select count(*)::int from public.sourcing_requests where id = any(${requestIds}::uuid[])) as requests,
    (select count(*)::int from public.sourcing_participants where request_id = any(${requestIds}::uuid[])) as invitations,
    (select count(*)::int from public.supplier_offers where request_id = any(${requestIds}::uuid[])) as offers,
    (select count(*)::int from public.workspace_records where owner_id = any(${accounts}::uuid[])) as workspace`;
  assert.deepEqual({ ...residue }, { users: 0, sessions: 0, imports: 0, requests: 0, invitations: 0, offers: 0, workspace: 0 });
  reports.push("Independent cleanup check found zero fixture users, sessions, imports, requests, invitations, offers and workspace records. No test passwords or tokens were issued.");
}

try {
  await verifySchema();
  if (!preflight) await verifyWorkflow();
  for (const report of reports) console.log(report);
} catch (error) {
  for (const report of reports) console.log(report);
  const code = /^[A-Z0-9_]+$/.test(error.code ?? "") ? error.code : "assertion";
  console.error(`Reverse sourcing verification stopped during ${stage} (${code}).`);
  process.exitCode = 1;
} finally { await sql.end({ timeout: 5 }); }
