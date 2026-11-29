import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authConfig, sessionCookieName, sessionCookieOptions } from "./auth/config";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const config = authConfig();
  if (!config || !request.cookies.getAll().some(({ name }) =>
    name === sessionCookieName || name.startsWith(sessionCookieName + "."))) return response;

  const client = createServerClient(config.url, config.key, {
    cookieOptions: { name: sessionCookieName, ...sessionCookieOptions(config.origin) },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const { name, value } of values) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of values) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
      },
    },
  });
  // Refresh before protected rendering. Identity is checked independently in the server page/action.
  await client.auth.getSession().catch(() => undefined);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  // POST actions validate their own sessions and can persist refreshed cookies.
  matcher: [{ source: "/account/:path*", missing: [{ type: "header", key: "next-action" }] },
    { source: "/onboarding", missing: [{ type: "header", key: "next-action" }] },
    { source: "/auth/reset", missing: [{ type: "header", key: "next-action" }] }],
};
