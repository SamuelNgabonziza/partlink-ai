import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";

const project = "zfbetdpwvkszwslmcrgp";
const url = "https://" + project + ".supabase.co";
const config = parseEnv(await readFile(new URL("../.env.local", import.meta.url), "utf8"));
assert.ok(config.NEXT_PUBLIC_SUPABASE_URL === url && config.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_"));
const publishable = config.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.PARTLINK_VERIFICATION_ADMIN?.trim().replace(/^(["'])(.*)\1$/, "$2");
delete process.env.PARTLINK_VERIFICATION_ADMIN;
assert.ok(process.env.PARTLINK_VERIFICATION_LAUNCHER === "partlink-masked-powershell-v1" &&
  /^sb_secret_[\w-]+$/.test(secret ?? ""), "Use the masked -Workspace launcher and development project secret key.");

function client(key) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, options) => fetch(input, { ...options, redirect: "error", signal: AbortSignal.timeout(30_000) }) },
  });
}
const admin = client(secret).auth.admin;
const run = randomUUID();
const fixtures = ["a", "b"].map(label => ({ id: randomUUID(), email: `partlink-5d1-${run}-${label}@example.com` }));
const password = randomBytes(30).toString("base64url") + "9aA!";
const evidence = { project, run, fixtures, checks: [], stage: "preflight", removed: [] };
const dir = new URL("../artifacts/phase5d-verification/" + run + "/", import.meta.url);
await mkdir(dir, { recursive: true });
async function checkpoint(stage) {
  evidence.stage = stage;
  await writeFile(new URL("hosted-run.json", dir), JSON.stringify(evidence, null, 2) + "\n");
}
function ok(result, action) {
  if (result.error) throw new Error(action + " failed (" + (result.error.code ?? result.error.status ?? "request") + ")");
  return result.data;
}
async function signIn(fixture) {
  const user = client(publishable);
  const identity = ok(await user.auth.signInWithPassword({ email: fixture.email, password }), "Synthetic sign-in");
  assert.ok(identity.user.id === fixture.id && identity.session, "Synthetic session identity");
  return user;
}
async function testAccessAndConcurrency(owner, device, other) {
  const key = { record_kind: "preferences", record_key: "defaults" };
  const make = (base, currency) => ({ ...key, account: fixtures[0].id, base_revision: base, operation_id: randomUUID(),
    workspace_payload: currency ? { version: 1, preferences: { currency, category: "keyboard", remember: false } } : null });
  const rpc = (user, op) => user.rpc("sync_workspace_record", op);
  const create = make(0, "UGX");
  const created = ok(await rpc(owner, create), "Create");
  assert.equal(created.status, "saved");
  assert.equal(created.record.revision, 1);
  assert.deepEqual(ok(await rpc(device, create), "Create replay"), created);
  const edits = [make(1, "KES"), make(1, "USD")];
  const results = await Promise.all([rpc(owner, edits[0]), rpc(device, edits[1])]);
  const responses = results.map(result => ok(result, "Concurrent edit"));
  assert.deepEqual(responses.map(r => r.status).sort(), ["conflict", "saved"]);
  const winner = responses.findIndex(r => r.status === "saved");
  const saved = responses[winner];
  assert.equal(saved.record.revision, 2);
  assert.deepEqual(saved.record.payload, edits[winner].workspace_payload);
  assert.deepEqual(responses[1 - winner].record, saved.record);
  assert.deepEqual(ok(await rpc(owner, edits[winner]), "Update replay"), saved);

  const rows = user => user.from("workspace_records").select("revision,last_operation,payload").eq("kind", "preferences").eq("record_id", "defaults");
  assert.deepEqual(ok(await rows(other), "Other account read"), []);
  assert.equal((await rpc(other, make(2, null))).error?.code, "42501");
  for (const user of [owner, other]) {
    const direct = await user.from("workspace_records").update({ payload: null })
      .eq("owner_id", fixtures[0].id).eq("kind", "preferences").eq("record_id", "defaults");
    assert.equal(direct.error?.code, "42501");
  }
  const guest = client(publishable);
  assert.equal((await rows(guest)).error?.code, "42501");
  assert.equal((await rpc(guest, make(2, null))).error?.code, "42501");
  assert.deepEqual(ok(await rows(device), "Read durable winner"), [{
    revision: 2, last_operation: edits[winner].operation_id, payload: saved.record.payload,
  }]);
  const isolated = ok(await rpc(other, { ...create, account: fixtures[1].id, operation_id: randomUUID() }), "Second account save");
  assert.equal(isolated.record.revision, 1);
  const deletion = make(2, null);
  const tombstone = ok(await rpc(device, deletion), "Delete");
  assert.equal(tombstone.record.revision, 3);
  assert.equal(tombstone.record.payload, null);
  assert.deepEqual(ok(await rpc(owner, deletion), "Delete replay"), tombstone);
  assert.equal(ok(await rpc(owner, create), "Stale import").status, "conflict");
  assert.equal(ok(await rpc(other, { ...make(1, null), account: fixtures[1].id }), "Second account delete").status, "saved");
}

async function browserJourney() {
  const child = spawn(process.execPath, ["scripts/run-browser-tests.mjs", "--hosted-workspace"], {
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
      PARTLINK_HOSTED_SYNC_RUN: run, PARTLINK_SYNTHETIC_PASSWORD: password },
    windowsHide: true, stdio: "inherit",
  });
  const code = await new Promise((resolve, reject) => { child.once("close", resolve); child.once("error", reject); });
  assert.equal(code, 0, "Live workspace browser journey");
}

try {
  await checkpoint("preflight");
  const guestRead = await client(publishable).from("workspace_records").select("revision").limit(0);
  assert.equal(guestRead.error?.code, "42501", "Expected the protected workspace table before provisioning");
  await readFile(new URL("../.next/BUILD_ID", import.meta.url), "utf8");
  await checkpoint("synthetic account provisioning");
  const users = [];
  for (const fixture of fixtures) {
    const { user } = ok(await admin.createUser({ ...fixture, password, email_confirm: true,
      app_metadata: { partlink_workspace_test: run } }), "Provision confirmed synthetic account");
    assert.ok(user.id === fixture.id, "Reserved fixture ID");
    const session = await signIn(fixture);
    ok(await session.from("profiles").insert({ display_name: "Synthetic workspace test" }), "Create own profile");
    users.push(session);
  }
  await checkpoint("hosted Data API");
  await testAccessAndConcurrency(users[0], await signIn(fixtures[0]), users[1]);
  evidence.checks.push("Two owner sessions, concurrent same-revision edits, durable winner, exact retries, isolation, denied writes and tombstones");
  await checkpoint("live signed-in browser journey");
  await browserJourney();
  evidence.checks.push("Live login, selected import, cross-device save, offline conflict resolution, sign-out, second account and cloud deletion");
} catch (error) {
  process.exitCode = 1;
  // Assertions and SDK responses can carry user/session objects. Log only the stage.
  console.error("Hosted workspace verification stopped during " + evidence.stage + ".");
  evidence.failedStage = evidence.stage;
  evidence.failedLine = error?.stack?.match(/verify-workspace-hosted\.mjs:(\d+):\d+/)?.[1];
} finally {
  for (const fixture of fixtures) {
    try {
      const found = await admin.getUserById(fixture.id);
      if (found.error?.status === 404 && found.error.code === "user_not_found") continue;
      const { user } = ok(found, "Cleanup identity check");
      assert.ok(user.id === fixture.id && user.email === fixture.email && user.app_metadata.partlink_workspace_test === run);
      ok(await admin.deleteUser(fixture.id), "Delete exact synthetic account");
      evidence.removed.push(fixture.id);
    } catch {
      process.exitCode = 1;
      evidence.cleanupNeedsReview = true;
    }
  }
  await checkpoint("finished");
  console.log("Hosted workspace evidence: artifacts/phase5d-verification/" + run + "/hosted-run.json");
}
