/** @type {import("next").NextConfig} */
const config = {
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: ["genkit", "@genkit-ai/next"],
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
