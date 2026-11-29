import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID, X509Certificate } from "node:crypto";
import { createRequire } from "node:module";
import { parseEnv } from "node:util";

const project = "zfbetdpwvkszwslmcrgp";
const api = "https://" + project + ".supabase.co";
const poolerHost = "aws-1-eu-west-1.pooler.supabase.com";
const launcherId = "partlink-masked-powershell-v1";
const launcherVariables = {
  launcher: "PARTLINK_VERIFICATION_LAUNCHER",
  adminKey: "PARTLINK_VERIFICATION_ADMIN",
  databasePassword: "PARTLINK_VERIFICATION_DB",
  caPath: "PARTLINK_VERIFICATION_CA",
};

function validateLauncher({ launcher, adminKey, databasePassword, caPath }) {
  assert.ok(launcher === launcherId, "Launch verification with run-auth-verification.ps1.");
  assert.ok(typeof adminKey === "string" && adminKey.trim(), "Auth Admin key did not reach Node from the masked prompt.");
  let normalizedKey = adminKey.trim();
  if (/^(["']).*\1$/.test(normalizedKey)) normalizedKey = normalizedKey.slice(1, -1).trim();
  assert.ok(/^sb_secret_[A-Za-z0-9_-]+$/.test(normalizedKey),
    "The Auth Admin key must be the project's modern sb_secret_ key. Copy the key value from Settings > API Keys.");
  assert.ok(typeof databasePassword === "string" && databasePassword.length > 0,
    "Database password did not reach Node from the masked prompt.");
  assert.ok(typeof caPath === "string" && caPath.length > 0, "The Supabase CA certificate path did not reach Node.");
  return { adminKey: normalizedKey, databasePassword, caPath };
}

function validateCa(certificate) {
  const pem = certificate.toString("utf8").trim();
  const blocks = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
  if (blocks && blocks.join("").replace(/\s/g, "") !== pem.replace(/\s/g, "")) {
    throw new Error("Use the project's CA certificate file from Supabase Database Settings.");
  }
  let certificates;
  try {
    certificates = (blocks ?? [certificate]).map(block => new X509Certificate(block));
  } catch {
    throw new Error("Use the project's CA certificate file from Supabase Database Settings.");
  }
  assert.ok(certificates.every(cert => cert.ca), "The supplied certificate is not a CA certificate.");
  return certificates.map(cert => cert.toString());
}

function requestHeaders(path, { admin, token, data, schema }, { adminKey, key }) {
  assert.ok(!admin || /^\/auth\/v1\/admin\/users(?:\/[a-f0-9-]{36})?$/.test(path),
    "Admin credentials are limited to synthetic user lifecycle.");
  assert.ok(!admin || !token, "Admin requests must not include a user token.");
  return {
    apikey: admin ? adminKey : key,
    ...(!admin && token ? { authorization: "Bearer " + token } : {}),
    ...(data ? { "content-type": "application/json" } : {}),
    ...(path.startsWith("/rest/") ? { prefer: "return=representation" } : {}),
    ...(schema ? { "accept-profile": schema } : {}),
  };
}

const input = {};
for (const [field, variable] of Object.entries(launcherVariables)) {
  input[field] = process.env[variable];
  delete process.env[variable];
}
const { adminKey, databasePassword, caPath } = validateLauncher(input);
input.adminKey = undefined;
input.databasePassword = undefined;
const ca = validateCa(await readFile(caPath).catch(() => {
  throw new Error("Could not read the Supabase CA certificate. Check -CaCertificatePath.");
}));

if (process.argv.includes("--self-test")) {
  const syntheticAdmin = "sb_secret_" + "partlink_synthetic_handoff_only";
  const syntheticPassword = '  synthetic-db!$%@:"^&\'  ';
  assert.ok(adminKey === syntheticAdmin && databasePassword === syntheticPassword,
    "Synthetic PowerShell-to-Node values were not preserved.");
  assert.ok(Object.values(launcherVariables).every(variable => process.env[variable] === undefined));
  const candidate = { launcher: launcherId, adminKey, databasePassword, caPath };
  assert.throws(() => validateLauncher({ ...candidate, launcher: undefined }), /Launch verification/);
  assert.throws(() => validateLauncher({ ...candidate, adminKey: undefined }), /did not reach Node/);
  assert.throws(() => validateLauncher({ ...candidate, adminKey: "sb_publishable_synthetic" }), /modern sb_secret_/);
  assert.throws(() => validateLauncher({ ...candidate, adminKey: "sb_secret_synthetic text" }), /modern sb_secret_/);
  assert.throws(() => validateLauncher({ ...candidate, databasePassword: "" }), /Database password/);
  assert.throws(() => validateLauncher({ ...candidate, caPath: "" }), /certificate path/);
  assert.throws(() => validateCa(Buffer.from("synthetic invalid certificate")), /project's CA certificate/);
  const key = "sb_publishable_synthetic";
  const adminHeaders = requestHeaders("/auth/v1/admin/users", { admin: true, data: {} }, { adminKey, key });
  assert.ok(adminHeaders.apikey === adminKey && !Object.hasOwn(adminHeaders, "authorization"));
  const userHeaders = requestHeaders("/rest/v1/repair_jobs", { token: "synthetic-user" }, { adminKey, key });
  assert.ok(userHeaders.apikey === key && userHeaders.authorization === "Bearer synthetic-user");
  assert.throws(() => requestHeaders("/rest/v1/repair_jobs", { admin: true }, { adminKey, key }), /limited/);
  console.log("Offline self-test passed: masked handoff, modern key normalization, fail-closed validation, Auth headers and CA file.");
  process.exit(0);
}

const local = parseEnv(await readFile(new URL("../.env.local", import.meta.url), "utf8"));
assert.ok(local.NEXT_PUBLIC_SUPABASE_URL === api, "Project URL does not match approved development project");
const key = local.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(key?.startsWith("sb_publishable_"), "Configured project publishable key required");

const tooling = createRequire(new URL("../artifacts/phase5b/runtime/", import.meta.url));
const postgres = tooling("postgres");
const db = postgres({
  host: poolerHost, port: 5432, database: "postgres",
  username: "postgres." + project, password: databasePassword, ssl: { rejectUnauthorized: true, ca, servername: poolerHost }, max: 1, connect_timeout: 10,
});
const evidenceDir = new URL("../artifacts/phase5b-hosted/", import.meta.url);
const runId = randomUUID();
const checks = [];
const attempts = [];
const password = randomUUID() + "Aa9!";
let stage = "preflight";
let cleanupVerified = false;

async function request(path, { token, method = "GET", data, schema, admin = false } = {}) {
  const response = await fetch(api + path, {
    method, redirect: "error", signal: AbortSignal.timeout(10000),
    headers: requestHeaders(path, { admin, token, data, schema }, { adminKey, key }),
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

async function saveEvidence() {
  await mkdir(evidenceDir, { recursive: true });
  await writeFile(new URL("auth-data-api-" + runId + ".json", evidenceDir),
    JSON.stringify({ project, runId, stage, checks, attempts, cleanupVerified }, null, 2) + "\n");
}

try {
  const migrations = await db.unsafe("select version from supabase_migrations.schema_migrations order by version");
  assert.deepEqual(migrations.map(row => row.version), ["20261128191441", "20261128191444", "20261128191446"], "Unexpected hosted migration history");
  const [baselineCounts] = await db.unsafe("select (select count(*) from auth.users)::int as users, (select count(*) from public.profiles)::int as profiles");
  assert.deepEqual(baselineCounts, { users: 0, profiles: 0 }, "Expected an empty dedicated project before test writes");
  await saveEvidence();
  const baseline = await rest("catalogue_releases?select=revision_id");
  expectStatus(baseline, 200, "Anonymous can query catalogue");
  assert.deepEqual(baseline.value, [], "Require a disposable, freshly migrated stack with no releases");
  checks.push("Anonymous can query the empty public projection");

  expectStatus(await auth("settings"), 200, "Auth endpoint");
  stage = "Auth Admin credential preflight";
  const adminProbe = await auth("admin/users/00000000-0000-0000-0000-000000000000", { admin: true });
  if (adminProbe.status !== 404) {
    console.error("Auth Admin read-only probe returned HTTP " + adminProbe.status + ".");
    throw new Error("Expected Auth Admin to authenticate and report that the reserved user ID is absent.");
  }
  checks.push("Auth Admin key accepted by the read-only account lookup");
  for (const role of ["consumer", "technician", "supplier", "competitor", "unrelated"]) {
    stage = "provision " + role;
    const email = "partlink-verify-" + runId + "-" + role + "@example.com";
    const attempt = { role, email };
    attempts.push(attempt);
    await saveEvidence();
    const created = await auth("admin/users", { admin: true, method: "POST", data: {
      email, password, email_confirm: true, user_metadata: { partlink_verification_run: runId, role: "supplier" },
    } });
    assert.ok([200, 201].includes(created.status), "Create confirmed synthetic Auth user without email");
    assert.ok(/^[0-9a-f-]{36}$/i.test(created.value?.id), "Auth Admin returned a user ID");
    attempt.id = created.value.id;
    await saveEvidence();
    const login = await auth("token?grant_type=password", { method: "POST", data: { email, password } });
    expectStatus(login, 200, "Password login");
    const { access_token: token, refresh_token: refresh, user } = login.value;
    assert.ok(token && refresh && /^[0-9a-f-]{36}$/i.test(user.id), "Auth issued a test session");
    const identity = await auth("user", { token });
    expectStatus(identity, 200, "Read authenticated session identity");
    assert.equal(identity.value.id, user.id);
    assert.equal(user.id, attempt.id);
    users[role] = { id: user.id, token, refresh };
    expectStatus(await rest("profiles", { token, method: "POST", data: { display_name: "Synthetic " + role } }), 201, "Create own profile");
    assert.deepEqual((await rest("account_roles", { token })).value, [], "Editable user metadata grants no app role");
  }

  const refresh = await auth("token?grant_type=refresh_token", { method: "POST", data: { refresh_token: users.consumer.refresh } });
  expectStatus(refresh, 200, "Refresh synthetic session");
  assert.ok(refresh.value.refresh_token, "Refreshed session has a refresh token");
  users.consumer.token = refresh.value.access_token;
  expectStatus(await auth("user", { token: "invalid-token" }), 403, "Invalid session denied");
  checks.push("Admin-created synthetic users, password sign-in, user identity, refresh and invalid-token denial");

  stage = "catalogue boundaries";
  const privateSchema = await rest("evidence_sources", { token: users.consumer.token, schema: "partlink_catalogue" });
  expectStatus(privateSchema, 406, "Private schema absent from Data API");
  await protectedWrite("/rest/v1/catalogue_releases", { token: users.consumer.token, method: "POST", data: { revision_id: "forbidden", snapshot: {} } });
  expectStatus(await rest("rpc/publish_revision?target=forbidden", { token: users.consumer.token }), 404, "Publication RPC is not exposed");
  checks.push("Empty public projection, private schema denial, and publication write denial");

  stage = "provision app roles";
  await db.begin(async sql => {
    for (const role of ["consumer", "technician", "supplier", "competitor"]) {
      await sql`insert into public.account_roles (user_id, role) values (${users[role].id}, ${role === "competitor" ? "supplier" : role})`;
    }
    for (const role of ["supplier", "competitor"]) {
      await sql`insert into public.supplier_profiles (user_id,trading_name) values (${users[role].id}, ${"Synthetic test " + role})`;
    }
  });
  stage = "repair and quotation isolation";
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

  stage = "supplier access and revocation";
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

  stage = "session logout";
  const logout = await auth("logout?scope=local", { token: users.consumer.token, method: "POST" });
  expectStatus(logout, 204, "Auth logout");
  const afterLogout = await auth("token?grant_type=refresh_token", { method: "POST", data: { refresh_token: refresh.value.refresh_token } });
  assert.ok(![200, 201].includes(afterLogout.status), "Revoked refresh token cannot renew the session");
  checks.push("Logout revokes refresh");
  stage = "tests passed";
} catch {
  process.exitCode = 1;
  console.error("Hosted test stopped at: " + stage);
} finally {
  try {
    if (attempts.length) {
      const exactEmails = attempts.map(entry => entry.email);
      const found = await db`select id, email from auth.users where raw_user_meta_data->>'partlink_verification_run' = ${runId} and email = any(${db.array(exactEmails, 25)}::text[])`;
      for (const row of found) {
        const match = attempts.find(entry => entry.email === row.email);
        assert.ok(!match.id || match.id === row.id, "Synthetic Auth ID changed");
        match.id = row.id;
        try {
          const removed = await auth("admin/users/" + row.id, { admin: true, method: "DELETE" });
          match.removed = removed.status === 200 || removed.status === 204;
        } catch { match.removed = false; }
      }
      const ids = attempts.map(entry => entry.id).filter(Boolean);
      const [counts] = await db`select
        (select count(*) from auth.users where email=any(${db.array(exactEmails, 25)}::text[]))::int as auth_users,
        (select count(*) from public.profiles where user_id=any(${db.array(ids, 2950)}::uuid[]))::int as profiles,
        (select count(*) from public.account_roles where user_id=any(${db.array(ids, 2950)}::uuid[]))::int as roles,
        (select count(*) from public.supplier_profiles where user_id=any(${db.array(ids, 2950)}::uuid[]))::int as suppliers,
        (select count(*) from public.sourcing_participants where owner_id=any(${db.array(ids, 2950)}::uuid[]) or supplier_id=any(${db.array(ids, 2950)}::uuid[]))::int as shares,
        (select count(*) from public.repair_jobs where owner_id=any(${db.array(ids, 2950)}::uuid[]))::int as jobs,
        (select count(*) from public.repair_quotations where owner_id=any(${db.array(ids, 2950)}::uuid[]))::int as quotes,
        (select count(*) from public.sourcing_requests where owner_id=any(${db.array(ids, 2950)}::uuid[]))::int as requests,
        (select count(*) from public.supplier_offers where owner_id=any(${db.array(ids, 2950)}::uuid[]) or supplier_id=any(${db.array(ids, 2950)}::uuid[]))::int as offers`;
      assert.ok(Object.values(counts).every(count => count === 0), "Synthetic records remain");
    }
    cleanupVerified = true;
  } catch {
    console.error("Cleanup could not be verified. Retain the run evidence and review exact synthetic identifiers before a retry.");
    process.exitCode = 1;
  } finally {
    await saveEvidence();
    await db.end();
  }
}
console.log(JSON.stringify({ runId, stage, checks, cleanupVerified }));
