export const releaseBranch = "release/mobile-acceptance";
export const sharedProjectRef = "zfbetdpwvkszwslmcrgp";

/** @param {NodeJS.ProcessEnv} env */
export function isMobilePreview(env) {
  return env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === releaseBranch;
}

/** @param {NodeJS.ProcessEnv} env */
export function founderPreview(env) {
  const origin = env.PARTLINK_AUTH_ORIGIN ?? "";
  const owner = env.PARTLINK_PREVIEW_FOUNDER_ID ?? "";
  if (!isMobilePreview(env) || env.PARTLINK_PREVIEW_DATABASE_MODE !== "founder-read-only" ||
      env.PARTLINK_PREVIEW_SUPABASE_REF !== sharedProjectRef ||
      env.NEXT_PUBLIC_SUPABASE_URL !== "https://" + sharedProjectRef + ".supabase.co" ||
      !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin) ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(owner)) return;
  return { origin, owner };
}

const readRpcs = new Set([
  "/rest/v1/rpc/list_supplier_inventory",
  "/rest/v1/rpc/read_inventory_reservations",
  "/rest/v1/rpc/read_marketplace_quotes",
  "/rest/v1/rpc/read_market_orders",
]);
const tokenGrants = new Set(["password", "pkce", "refresh_token"]);

/** Allow only the existing session flows and strictly read-only database operations.
 * @param {string} path @param {string} method @param {string | null} grant
 */
export function previewSupabaseRequest(path, method, grant) {
  if (path === "/auth/v1/user") return method === "GET";
  if (path === "/auth/v1/token") return method === "POST" && tokenGrants.has(grant);
  if (path === "/auth/v1/logout") return method === "POST";
  if (path.startsWith("/rest/v1/rpc/")) return (method === "POST" || method === "GET") && readRpcs.has(path);
  return path.startsWith("/rest/v1/") && (method === "GET" || method === "HEAD");
}
