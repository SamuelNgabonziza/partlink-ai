import "server-only";
import { configuredAuthOrigin } from "./founder-preview.mjs";

export const googleCallbackPath = "/auth/callback/google";

export function googleSignInEnabled() {
  return process.env.PARTLINK_GOOGLE_SIGN_IN_ENABLED === "1";
}

export function authConfig() {
  const { NEXT_PUBLIC_SUPABASE_URL: value, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = process.env;

  if (!value || !key || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) return;
  try {
    const url = new URL(value);
    const configured = configuredAuthOrigin(process.env);
    if (!configured) return;
    const origin = new URL(configured);
    if (![url, origin].every(allowedOrigin)) return;
    return { url: url.origin, key, origin: origin.origin };
  } catch {
    return;
  }
}

function allowedOrigin(url: URL) {
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  return !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash &&
    (url.protocol === "https:" || (loopback && url.protocol === "http:"));
}

export const sessionCookieName = "partlink-auth";

export function sessionCookieOptions(origin: string) {
  return {

    path: "/",
    sameSite: "lax" as const,
    secure: origin.startsWith("https://"),
    httpOnly: true,
  };
}
