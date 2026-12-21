import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";

const samplePassword = "Synthetic-password-5c";
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");

export async function startAuthStub() {
  const users = new Map();
  const profiles = new Map();
  const sessions = new Map();
  const googleCodes = new Map();
  const workspace = new Map();
  const catalogueImports = new Map();
  function addUser(email, accountExperience, profile) {
    const user = {
      id: randomUUID(), aud: "authenticated", role: "authenticated", email,
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: { account_experience: accountExperience },
      created_at: new Date().toISOString(), email_confirmed_at: new Date().toISOString(),
    };
    users.set(email, { user, password: samplePassword });
    if (profile) profiles.set(user.id, { display_name: profile });
    return user;
  }
  addUser("consumer@example.invalid", "consumer");
  addUser("screen-customer@example.invalid", "consumer");
  const googleUser = addUser("google@example.invalid", "consumer");
  googleUser.app_metadata = { provider: "google", providers: ["google"] };
  for (const browser of ["chromium", "webkit"]) {
    for (const identity of ["a", "b"]) addUser("sync-" + browser + "-" + identity + "@example.invalid", "technician", "Synthetic Workspace " + identity.toUpperCase());
  }
  let pendingConfirmation;
  const technician = addUser("technician@example.invalid", "technician", "Test Technician");
  const sourcingTechnician = addUser("sourcing-technician@example.invalid", "technician", "Synthetic Sourcing Technician");
  const supplier = addUser("supplier@example.invalid", "supplier", "Test Supplier");
  const alternate = addUser("supplier-other@example.invalid", "supplier", "Synthetic Second Supplier");
  addUser("outsider@example.invalid", "consumer", "Synthetic Observer");
  addUser("renew@example.invalid", "consumer", "Refresh Account");
  addUser("recover@example.invalid", "consumer", "Recovery Account");
  const roles = new Map([[supplier.id, ["supplier"]], [alternate.id, ["supplier"]],
    [technician.id, ["technician"]], [sourcingTechnician.id, ["technician"]]]);
  const supplierNames = new Map([[supplier.id, "Synthetic Supply"], [alternate.id, "Synthetic Second Supply"]]);
  if (process.env.PARTLINK_MARKETPLACE_DB_TEST === "1") {
    const marketSupplier = addUser("supplier-marketplace@example.invalid", "supplier", "Synthetic Market Supplier");
    roles.set(marketSupplier.id, ["supplier"]);
    supplierNames.set(marketSupplier.id, "Synthetic Marketplace Business");
  }
  const sourcing = process.env.PARTLINK_SOURCING_DB_TEST === "1"
    ? await (await import("./sourcing-db.mjs")).startSourcingDatabase([...users.values()].map(item => item.user), roles, supplierNames) : null;

  function session(user, short = false) {
    const sessionId = randomUUID();
    const exp = Math.floor(Date.now() / 1000) + (short ? 2 : 3600);
    const access_token = [encode({ alg: "HS256", typ: "JWT" }), encode({ sub: user.id, exp, session_id: sessionId }), "test"].join(".");
    const refresh_token = randomUUID();
    sessions.set(access_token, { user, refresh_token, revoked: false, requiresRefresh: short });
    return { access_token, refresh_token, expires_in: short ? 2 : 3600, expires_at: exp, token_type: "bearer", user };
  }

  const server = createServer(async (request, response) => {
    const json = (status, data) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(data));
    };
    const error = (status, code) => json(status, { code, message: "Synthetic test response" });
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      const method = request.method;
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
      if (url.pathname === "/partlink-test/marketplace-model" && process.env.PARTLINK_BROWSER_MARKETPLACE_MODEL === "1") {
        if (method !== "POST" || request.headers["x-goog-api-key"] !== "controlled-fixture") return error(403, "fixture_only");
        const turn = JSON.parse(body.contents[0].parts[0].text);
        if (turn.question.includes("provider unavailable")) return error(503, "synthetic_provider_outage");
        let parts;
        if (body.toolConfig.functionCallingConfig.mode === "ANY") {
          const q = /LOCAL-MKT-12C/i.test(turn.question) ? "LOCAL-MKT-12C" : turn.previousPublicFilters?.q;
          parts = [{ functionCall: { name: "search_marketplace", args: q ? { q } : {}, id: "fixture-call" },
            thoughtSignature: "controlled-fixture-signature" }];
        } else {
          const prior = body.contents[1].parts[0];
          const reply = body.contents[2].parts[0].functionResponse;
          if (prior.thoughtSignature !== "controlled-fixture-signature" || reply.id !== "fixture-call") return error(422, "continuation_missing");
          const first = reply.response.offers[0];
          parts = [{ text: JSON.stringify({ highlights: first ? [{ index: 0, reason: first.inStock ? "reported-in-stock" : "within-budget" }] : [], next: "none" }) }];
        }
        return json(200, { candidates: [{ finishReason: "STOP", content: { role: "model", parts } }] });
      }
      const token = request.headers.authorization?.replace(/^Bearer /, "");
      const active = sessions.get(token);
      const user = active && !active.revoked && !active.requiresRefresh ? active.user : undefined;
      const account = users.get(body.email);
      const relation = url.pathname.startsWith("/rest/v1/") ? url.pathname.slice("/rest/v1/".length) : "";
      if (sourcing?.accepts(relation)) {
        const result = await sourcing.serve(relation, user, method, body, url.searchParams);
        return json(result.status, result.body);
      }
      switch (url.pathname) {
        case "/auth/v1/authorize": {
          const callback = url.searchParams.get("redirect_to");
          const challenge = url.searchParams.get("code_challenge");
          if (method !== "GET" || url.searchParams.get("provider") !== "google" ||
              callback !== "http://127.0.0.1:3100/auth/callback/google" || !/^[A-Za-z0-9_-]{43}$/.test(challenge ?? "") ||
              url.searchParams.get("code_challenge_method")?.toLowerCase() !== "s256") return error(400, "validation_failed");
          const code = randomUUID();
          googleCodes.set(code, challenge);
          response.writeHead(302, { Location: callback + "?code=" + code });
          return response.end();
        }
        case "/auth/v1/token": {
          const grant = url.searchParams.get("grant_type");
          if (grant === "refresh_token") {
            const before = [...sessions.values()].find(value => value.refresh_token === body.refresh_token && !value.revoked);
            if (!before) return error(400, "refresh_token_not_found");
            before.revoked = true;
            return json(200, session(before.user));
          }
          if (grant === "pkce") {
            const challenge = googleCodes.get(body.auth_code);
            if (challenge) {
              googleCodes.delete(body.auth_code);
              if (typeof body.code_verifier !== "string" || createHash("sha256").update(body.code_verifier).digest("base64url") !== challenge) {
                return error(400, "bad_code_verifier");
              }
              return json(200, session(googleUser));
            }
            if (!body.code_verifier || body.auth_code !== "synthetic-pkce-code") return error(400, "bad_code_verifier");
            return json(200, session(users.get("recover@example.invalid").user));
          }
          if (body.email === "network@example.invalid") return error(503, "unexpected_failure");
          if (!account || !account.user.email_confirmed_at || account.password !== body.password) return error(400, "invalid_credentials");
          return json(200, session(account.user, body.email === "renew@example.invalid"));
        }
        case "/auth/v1/signup": {
          if (!body.code_challenge || !url.searchParams.get("redirect_to")?.endsWith("/auth/callback")) return error(400, "validation_failed");
          if (account) return error(422, "user_already_exists");
          const created = addUser(body.email, body.data.account_experience);
          delete created.email_confirmed_at;
          pendingConfirmation = created;
          return json(200, created);
        }
        case "/auth/v1/recover":
        case "/auth/v1/resend":
          if (!url.searchParams.get("redirect_to")?.endsWith("/auth/callback")) return error(400, "validation_failed");
          return account ? json(200, {}) : error(400, "user_not_found");
        case "/auth/v1/verify":
          if (body.type === "recovery" && body.token_hash === "synthetic-recovery-token") {
            return json(200, session(users.get("recover@example.invalid").user));
          }
          if (body.type === "email" && body.token_hash === "synthetic-confirm-token" && pendingConfirmation) {
            const confirmed = pendingConfirmation;
            pendingConfirmation = undefined;
            confirmed.email_confirmed_at = new Date().toISOString();
            return json(200, session(confirmed));
          }
          return error(400, "otp_expired");
        case "/auth/v1/user":
          if (!user) return error(401, "session_not_found");
          if (method === "PUT") {
            if (body.data) Object.assign(user.user_metadata, body.data);
            if (body.password) users.get(user.email).password = body.password;
          }
          return json(200, user);
        case "/auth/v1/logout":
          if (!user) return error(401, "session_not_found");
          active.revoked = true;
          return json(200, {});
        case "/rest/v1/account_roles":
          if (!user || method !== "GET") return error(403, "42501");
          return json(200, (roles.get(user.id) ?? []).map(role => ({ role })));
        case "/rest/v1/supplier_profiles":
          if (!user || !roles.get(user.id)?.includes("supplier")) return error(403, "42501");
          if (method === "PATCH") {
            if (url.searchParams.get("user_id") !== "eq." + user.id || Object.keys(body).join() !== "trading_name") {
              return error(403, "42501");
            }
            supplierNames.set(user.id, body.trading_name);
            return json(200, { trading_name: supplierNames.get(user.id) });
          }
          return json(200, [{ trading_name: supplierNames.get(user.id) }]);
        case "/rest/v1/workspace_records": {
          if (!user || method !== "GET" || url.searchParams.get("owner_id") !== "eq." + user.id) return error(403, "42501");
          const rows = [...workspace.values()].filter(row => row.owner === user.id && row.payload !== null);
          return json(200, rows.sort((a, b) => a.kind.localeCompare(b.kind) || a.record_id.localeCompare(b.record_id)));
        }
        case "/rest/v1/catalogue_imports": {
          if (!user) return error(403, "42501");
          const records = catalogueImports.get(user.id) ?? [];
          if (method === "GET" && url.searchParams.get("owner_id") === "eq." + user.id) {
            const id = url.searchParams.get("id");
            const found = records.filter(row => !id || (id.startsWith("eq.") ? row.id === id.slice(3) : row.id > id.slice(3)))
              .sort((a, b) => a.id.localeCompare(b.id));
            const selection = (url.searchParams.get("select") ?? "").split(",");
            return json(200, found.map(row => Object.fromEntries(selection.map(field => [field, row[field]]))));
          }
          if (method !== "POST" || !Array.isArray(body) || body.some(row => "owner_id" in row)) return error(403, "42501");
          const key = row => [row.manufacturer, row.model, row.part_number].map(s => s.toLowerCase().replace(/[^a-z0-9]/g, "")).join("/");
          const identities = [...records, ...body].map(key);
          if (new Set(identities).size !== identities.length) return error(409, "23505");
          catalogueImports.set(user.id, [...records, ...body.map(row => ({ ...row, id: randomUUID() }))]);
          return json(201, {});
        }
        case "/rest/v1/rpc/sync_workspace_record": {
          if (!user || method !== "POST" || body.account !== user.id) return error(403, "42501");
          const key = [user.id, body.record_kind, body.record_key].join("/");
          const current = workspace.get(key);
          if (current?.operation === body.operation_id) return json(200, { status: "saved", record: current });
          if ((current?.revision ?? 0) !== body.base_revision) return json(200, { status: "conflict", record: current ?? null });
          const record = { kind: body.record_kind, record_id: body.record_key, revision: body.base_revision + 1,
            owner: user.id, updated_at: new Date().toISOString(), operation: body.operation_id, payload: body.workspace_payload };
          workspace.set(key, record);
          return json(200, { status: "saved", record });
        }
        case "/rest/v1/profiles":
          if (!user) return error(403, "42501");
          if (method === "GET") {
            const profile = profiles.get(user.id);
            return json(200, profile ? [profile] : []);
          }
          if (Object.keys(body).join() !== "display_name" ||
            (method === "PATCH" && url.searchParams.get("user_id") !== "eq." + user.id)) return error(403, "42501");
          profiles.set(user.id, { display_name: body.display_name });
          return json(200, profiles.get(user.id));
        default:
          return error(404, "unknown_route");
      }
    } catch {
      return error(500, "stub_failure");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  server.closeSourcingDatabase = sourcing?.close;
  return server;
}
