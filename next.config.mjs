import { founderPreview, isMobilePreview, sharedProjectRef } from "./src/auth/founder-preview.mjs";

if (isMobilePreview(process.env)) {
  const ref = process.env.PARTLINK_PREVIEW_SUPABASE_REF ?? "";
  if (!/^[a-z0-9]{20}$/.test(ref) || (ref === sharedProjectRef && !founderPreview(process.env)) ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://" + ref + ".supabase.co" ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_") ||
      !process.env.PARTLINK_PREVIEW_QUOTA_SECRET?.startsWith("sb_secret_") ||
      (ref !== sharedProjectRef && !process.env.PARTLINK_AUTH_ORIGIN) ||
      process.env.PARTLINK_MARKETPLACE_GEMINI !== "free-approved" || !process.env.GEMINI_API_KEY) {
    throw new Error("Mobile Preview requires branch-scoped Supabase and Gemini settings and an explicit founder read-only gate for the shared database.");
  }
}

/** @type {import("next").NextConfig} */
const config = {
  poweredByHeader: false,
  devIndicators: false,
  logging: { serverFunctions: false, incomingRequests: { ignore: [/^\/auth\/(?:callback|confirm)(?:[/?]|$)/] } },
  async headers() {
    return [{
      source: "/:path*",
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Content-Type-Options", value: "nosniff" }],
    }, ...["/auth/:path*", "/account/:path*", "/onboarding", "/assistant"].map(source => ({
      source,
      headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
    })), ...["/auth/:path*", "/account/:path*", "/onboarding", "/guest", "/assistant", "/api/:path*"].map(source => ({
      source,
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }))];
  },
};

export default config;
