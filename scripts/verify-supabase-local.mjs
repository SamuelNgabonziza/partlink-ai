
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const api = "http://127.0.0.1:54321";
const key = process.env.PARTLINK_LOCAL_API_KEY;
const cli = process.env.PARTLINK_SUPABASE_BIN || "supabase";
function isPublicKey(value) {
  if (value?.startsWith("sb_publishable_")) return true;
  try {
    return JSON.parse(Buffer.from(value?.split(".")[1] ?? "", "base64url").toString("utf8")).role === "anon";
  } catch { return false; }
}
assert.ok(isPublicKey(key), "Supply the disposable stack's local publishable or anon key");
const evidenceDir = new URL("../artifacts/phase5b-verification/", import.meta.url);
const checks = [];
const password = randomUUID() + "Aa9!";

async function request(path, { token, method = "GET", data, schema } = {}) {
  const response = await fetch(api + path, {
    method, redirect: "error", signal: AbortSignal.timeout(10000),
    headers: {
      apikey: key,
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(data ? { "content-type": "application/json" } : {}),
      ...(path.startsWith("/rest/") ? { prefer: "return=representation" } : {}),
      ...(schema ? { "accept-profile": schema } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const raw = await response.text();
  return { status: response.status, value: raw ? JSON.parse(raw) : null };
}

function expectStatus(result, code, description) {
  assert.equal(result.status, code, description);
}

async function protectedWrite(path, options, status = 403, code = "42501") {
  const response = await request(path, options);
  expectStatus(response, status, "Protected write must fail for " + path);
  assert.equal(response.value?.code, code, "Expected the requested authorization or integrity check");
}

const auth = (endpoint, options) => request("/auth/v1/" + endpoint, options);
const rest = (endpoint, options) => request("/rest/v1/" + endpoint, options);
const id = () => randomUUID();
const users = {};

try {
  const baseline = await rest("catalogue_releases?select=revision_id");
  expectStatus(baseline, 200, "Anonymous can query catalogue");
  assert.deepEqual(baseline.value, [], "Require a disposable, freshly migrated stack with no releases");
  checks.push("Anonymous can query the empty public projection");

  expectStatus(await auth("settings"), 200, "Auth endpoint");
  for (const role of ["consumer", "technician", "supplier", "competitor", "unrelated"]) {
    const email = role + "-" + randomUUID() + "@example.invalid";
    const signup = await auth("signup", { method: "POST", data: { email, password, data: { role: "supplier" } } });
    expectStatus(signup, 200, "Synthetic signup requires local email confirmation disabled");
    const login = await auth("token?grant_type=password", { method: "POST", data: { email, password } });
    expectStatus(login, 200, "Password login");
    const { access_token: token, refresh_token: refresh, user } = login.value;
    assert.ok(token && refresh && /^[0-9a-f-]{36}$/i.test(user.id), "Auth issued a test session");
    const identity = await auth("user", { token });
    expectStatus(identity, 200, "Read authenticated session identity");
    assert.equal(identity.value.id, user.id);
    users[role] = { id: user.id, token, refresh };
    expectStatus(await rest("profiles", { token, method: "POST", data: { display_name: "Synthetic " + role } }), 201, "Create own profile");
    assert.deepEqual((await rest("account_roles", { token })).value, [], "Editable signup metadata grants no app role");
  }

  const refresh = await auth("token?grant_type=refresh_token", { method: "POST", data: { refresh_token: users.consumer.refresh } });
  expectStatus(refresh, 200, "Refresh synthetic session");
  assert.ok(refresh.value.refresh_token, "Refreshed session has a refresh token");
  users.consumer.token = refresh.value.access_token;
  expectStatus(await auth("user", { token: "invalid-token" }), 401, "Invalid session denied");
  checks.push("Real signup, password sign-in, user identity, refresh and invalid-token denial");

  await mkdir(evidenceDir, { recursive: true });
  const runDir = await mkdtemp(fileURLToPath(new URL("run-", evidenceDir)));
  // The SQL CLI defaults to the local stack. Keep this fixture out of migration and seed paths.
  const fixture = runDir + "/fixture.sql";
  await writeFile(fixture, [
    "begin;",
    "insert into public.account_roles (user_id, role) values " +
      ["consumer", "technician", "supplier", "competitor"]
        .map(role => "('" + users[role].id + "','" + (role === "competitor" ? "supplier" : role) + "')").join(",") + ";",
    "insert into public.supplier_profiles (user_id,trading_name) values ('" + users.supplier.id + "','Synthetic supplier'),('" + users.competitor.id + "','Synthetic competitor');",
    "insert into partlink_catalogue.revisions (id,revision_date,summary,data_class,publication_approved_by,redistribution_basis) values ('verification-only',timezone('UTC',now())::date,'Synthetic gateway verification fixture','reviewed','Local harness','Disposable test fixture');",
    "insert into partlink_catalogue.evidence_sources (revision_id,id,publisher,title,edition,url,synthetic) values ('verification-only','private-fixture','Synthetic publisher','Private fixture','1','https://example.invalid/private',true);",
    "select partlink_catalogue.publish_revision('verification-only');",
    "commit;",
  ].join("\n"));
  const setup = spawnSync(cli, ["db", "query", "--file", fixture], { encoding: "utf8", timeout: 20000 });
  assert.equal(setup.status, 0, "Local CLI setup failed. Use the native Supabase executable and no remote flags");
  const release = await rest("catalogue_releases?select=revision_id,snapshot");
  expectStatus(release, 200, "Anonymous approved release");
  assert.equal(release.value[0].revision_id, "verification-only");
  assert.deepEqual(release.value[0].snapshot.sources, [], "Private citation excluded from projection");
  const privateSchema = await rest("evidence_sources", { token: users.consumer.token, schema: "partlink_catalogue" });
  expectStatus(privateSchema, 406, "Private schema absent from Data API");
  await protectedWrite("/rest/v1/catalogue_releases", { token: users.consumer.token, method: "POST", data: { revision_id: "forbidden", snapshot: {} } });
  checks.push("Anonymous approved projection, private schema denial, and publication write denial");

  const owner = users.consumer.token;
  const technician = users.technician.token;
  const supplier = users.supplier.token;
  const stranger = users.unrelated.token;
  const competitor = users.competitor.token;
  const job = id();
  const quote = id();
  expectStatus(await rest("repair_jobs", { token: owner, method: "POST", data: { id: job, title: "Synthetic repair" } }), 201, "Create own repair");
  expectStatus(await rest("repair_quotations", { token: owner, method: "POST", data: { id: quote, job_id: job } }), 201, "Create own quote");
  for (const token of [technician, supplier, stranger]) {
    for (const relation of ["repair_jobs", "repair_quotations"]) {
      const read = await rest(relation, { token });
      expectStatus(read, 200, "RLS filters private records");
      assert.deepEqual(read.value, []);
    }
  }
  await protectedWrite("/rest/v1/repair_quotations", { token: technician, method: "POST", data: { job_id: job } }, 409, "23503");
  await protectedWrite("/rest/v1/account_roles", { token: technician, method: "POST", data: { user_id: users.technician.id, role: "supplier" } });
  for (const operation of [
    ["repair_jobs?id=eq." + job, "PATCH", { title: "Denied" }],
    ["repair_quotations?id=eq." + quote, "DELETE", undefined],
  ]) {
    const result = await rest(operation[0], { token: technician, method: operation[1], data: operation[2] });
    expectStatus(result, 200, "Cross-account mutation matched no rows");
    assert.deepEqual(result.value, []);
  }
  assert.equal((await rest("repair_jobs?id=eq." + job, { token: owner })).value[0].title, "Synthetic repair");
  assert.equal((await rest("repair_quotations?id=eq." + quote, { token: owner })).value.length, 1);
  expectStatus(await rest("repair_jobs"), 401, "Anonymous workspace reading denied");
  checks.push("Owner access, anonymous and cross-account isolation, mutation denial and escalation denial");

  const sourcing = id();
  expectStatus(await rest("sourcing_requests", { token: owner, method: "POST", data: {
    id: sourcing, device_model: "Synthetic model", component: "touchpad", scope: "Synthetic connector", status: "open",
  } }), 201, "Create own sourcing request");
  assert.deepEqual((await rest("sourcing_requests", { token: supplier })).value, []);
  expectStatus(await rest("sourcing_participants", { token: owner, method: "POST", data: { request_id: sourcing, supplier_id: users.supplier.id } }), 201, "Share request with supplier");
  assert.equal((await rest("sourcing_requests", { token: supplier })).value[0].id, sourcing);
  const offer = {
    id: id(),
    owner_id: users.consumer.id, request_id: sourcing, supplier_id: users.supplier.id,
    origin: "authenticated-supplier", condition: "new", unit_price_minor: 25000, quantity: 1,
  };
  expectStatus(await rest("supplier_offers", { token: supplier, method: "POST", data: offer }), 201, "Supplier submits offer");
  assert.deepEqual((await rest("supplier_offers", { token: stranger })).value, []);
  expectStatus(await rest("sourcing_participants", { token: owner, method: "POST", data: { request_id: sourcing, supplier_id: users.competitor.id } }), 201, "Share with a competing supplier");
  assert.deepEqual((await rest("supplier_offers", { token: competitor })).value, [], "Other supplier offers remain private");
  const unauthorizedEdit = await rest("supplier_offers?id=eq." + offer.id, {
    token: competitor, method: "PATCH", data: { unit_price_minor: 1 },
  });
  expectStatus(unauthorizedEdit, 200, "Other supplier offer matched no editable row");
  assert.deepEqual(unauthorizedEdit.value, []);
  assert.equal((await rest("supplier_offers?id=eq." + offer.id, { token: supplier })).value[0].unit_price_minor, offer.unit_price_minor);
  await protectedWrite("/rest/v1/supplier_offers", { token: owner, method: "POST", data: offer });
  expectStatus(await rest("sourcing_participants?request_id=eq." + sourcing, { token: owner, method: "DELETE" }), 200, "Revoke supplier share");
  assert.deepEqual((await rest("sourcing_requests", { token: supplier })).value, []);
  assert.deepEqual((await rest("supplier_offers", { token: supplier })).value, []);
  await protectedWrite("/rest/v1/supplier_offers", { token: supplier, method: "POST", data: offer });
  checks.push("Supplier invitation, offer provenance, authorized participation and revocation");

  const logout = await auth("logout?scope=local", { token: users.consumer.token, method: "POST" });
  expectStatus(logout, 204, "Local Auth logout");
  const afterLogout = await auth("token?grant_type=refresh_token", { method: "POST", data: { refresh_token: refresh.value.refresh_token } });
  assert.ok(![200, 201].includes(afterLogout.status), "Revoked refresh token cannot renew the session");
  checks.push("Logout revokes refresh");
  console.log(checks.join("\n"));
} finally {
  await mkdir(evidenceDir, { recursive: true });
  await writeFile(new URL("auth-data-api.json", evidenceDir), JSON.stringify({ target: api, checks }, null, 2) + "\n");
}
