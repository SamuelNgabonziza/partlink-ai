import assert from "node:assert/strict";
import { test } from "node:test";
import { configuredAuthOrigin, founderPreview, previewSupabaseRequest } from "../src/auth/founder-preview.mjs";

const env = {
  VERCEL_ENV: "preview",
  VERCEL_GIT_COMMIT_REF: "release/mobile-acceptance",
  PARTLINK_PREVIEW_DATABASE_MODE: "founder-read-only",
  PARTLINK_PREVIEW_SUPABASE_REF: "zfbetdpwvkszwslmcrgp",
  NEXT_PUBLIC_SUPABASE_URL: "https://zfbetdpwvkszwslmcrgp.supabase.co",
  VERCEL_BRANCH_URL: "example-test-git-mobile.vercel.app",
  PARTLINK_PREVIEW_FOUNDER_ID: "00000000-0000-4000-8000-000000000001",
};

test("shared founder access is limited to the exact Preview configuration", () => {
  assert.deepEqual(founderPreview(env), { origin: "https://" + env.VERCEL_BRANCH_URL, owner: env.PARTLINK_PREVIEW_FOUNDER_ID });
  for (const [key, value] of Object.entries({
    VERCEL_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "main",
    PARTLINK_PREVIEW_DATABASE_MODE: "",
    PARTLINK_PREVIEW_SUPABASE_REF: "",
    NEXT_PUBLIC_SUPABASE_URL: "https://another.supabase.co",
    VERCEL_BRANCH_URL: "example-test-git-mobile.vercel.app/path",
    PARTLINK_PREVIEW_FOUNDER_ID: "",
  })) assert.equal(founderPreview({ ...env, [key]: value }), undefined, key);
});

test("founder origin only comes from the system hostname and is shared by auth and the assistant", () => {
  const manual = "https://other-configured.vercel.app";
  assert.equal(configuredAuthOrigin({ ...env, PARTLINK_AUTH_ORIGIN: manual }), "https://" + env.VERCEL_BRANCH_URL);
  for (const host of ["", "https://example.vercel.app", "example.vercel.app:443", "example.vercel.app.other.test", "example.vercel.app@other.test"]) {
    assert.equal(configuredAuthOrigin({ ...env, VERCEL_BRANCH_URL: host, PARTLINK_AUTH_ORIGIN: manual }), undefined);
  }
  assert.equal(configuredAuthOrigin({ ...env, VERCEL_ENV: "production", PARTLINK_AUTH_ORIGIN: manual }), manual);
  assert.equal(configuredAuthOrigin({ VERCEL_BRANCH_URL: env.VERCEL_BRANCH_URL }), "http://127.0.0.1:3000");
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
