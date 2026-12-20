import assert from "node:assert/strict";
import { test } from "node:test";
import { founderPreview, previewSupabaseRequest } from "../src/auth/founder-preview.mjs";

const env = {
  VERCEL_ENV: "preview",
  VERCEL_GIT_COMMIT_REF: "release/mobile-acceptance",
  PARTLINK_PREVIEW_DATABASE_MODE: "founder-read-only",
  PARTLINK_PREVIEW_SUPABASE_REF: "zfbetdpwvkszwslmcrgp",
  NEXT_PUBLIC_SUPABASE_URL: "https://zfbetdpwvkszwslmcrgp.supabase.co",
  PARTLINK_AUTH_ORIGIN: "https://example-test.vercel.app",
  PARTLINK_PREVIEW_FOUNDER_ID: "00000000-0000-4000-8000-000000000001",
};

test("shared founder access is limited to the exact Preview configuration", () => {
  assert.deepEqual(founderPreview(env), { origin: env.PARTLINK_AUTH_ORIGIN, owner: env.PARTLINK_PREVIEW_FOUNDER_ID });
  for (const [key, value] of Object.entries({
    VERCEL_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "main",
    PARTLINK_PREVIEW_DATABASE_MODE: "",
    PARTLINK_PREVIEW_SUPABASE_REF: "",
    NEXT_PUBLIC_SUPABASE_URL: "https://another.supabase.co",
    PARTLINK_AUTH_ORIGIN: "https://example-test.vercel.app/path",
    PARTLINK_PREVIEW_FOUNDER_ID: "",
  })) assert.equal(founderPreview({ ...env, [key]: value }), undefined, key);
});

test("Preview permits sign-in and authorized reads while denying data writes", () => {
  for (const [path, method, grant] of [
    ["/auth/v1/token", "POST", "password"],
    ["/auth/v1/token", "POST", "pkce"],
    ["/auth/v1/token", "POST", "refresh_token"],
    ["/auth/v1/logout", "POST", null],
    ["/rest/v1/profiles", "GET", null],
    ["/rest/v1/rpc/list_supplier_inventory", "POST", null],
    ["/rest/v1/rpc/read_market_orders", "POST", null],
  ]) assert.equal(previewSupabaseRequest(path, method, grant), true, path);
  for (const [path, method, grant] of [
    ["/auth/v1/signup", "POST", null],
    ["/auth/v1/user", "PUT", null],
    ["/rest/v1/profiles", "PATCH", null],
    ["/rest/v1/catalogue_imports", "POST", null],
    ["/rest/v1/supplier_inventory", "DELETE", null],
    ["/rest/v1/rpc/manage_sourcing", "POST", null],
    ["/rest/v1/rpc/manage_marketplace_quote", "POST", null],
    ["/rest/v1/rpc/place_market_order", "GET", null],
    ["/rest/v1/rpc/reserve_marketplace_model_call", "POST", null],
  ]) assert.equal(previewSupabaseRequest(path, method, grant), false, path);
});
