/** @type {import("next").NextConfig} */
const config = {
  poweredByHeader: false,
  devIndicators: false,
  logging: { serverFunctions: false, incomingRequests: { ignore: [/^\/auth\/(?:callback|confirm)(?:[/?]|$)/] } },
  async headers() {
    return [{
      source: "/:path*",
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Content-Type-Options", value: "nosniff" }],
    }, ...["/auth/:path*", "/account/:path*", "/onboarding"].map(source => ({
      source,
      headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
    }))];
  },
};

export default config;
