import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { founderPreview, isMobilePreview, sharedProjectRef } from "./auth/founder-preview.mjs";
import { authConfig, sessionCookieName, sessionCookieOptions } from "./auth/config";

function privateResponse(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const preview = founderPreview(process.env);
  const useSharedPreview = isMobilePreview(process.env) &&
    (process.env.PARTLINK_PREVIEW_SUPABASE_REF === sharedProjectRef ||
      process.env.PARTLINK_PREVIEW_DATABASE_MODE === "founder-read-only");
  if (useSharedPreview && !preview) return privateResponse(new NextResponse("Preview configuration unavailable", { status: 503 }));
  if (preview && request.nextUrl.origin !== preview.origin) return privateResponse(new NextResponse("Use the configured Preview address", { status: 403 }));
  let response = NextResponse.next({ request });
  if (!preview && (request.headers.has("next-action") ||
    !(["/", "/about", "/guest", "/assistant", "/onboarding", "/account"].includes(path) ||
      path.startsWith("/account/") || /^\/auth\/(sign-in|sign-up|forgot|verify|confirm|reset)$/.test(path)))) return response;
  if (preview && (path === "/auth/sign-in" || (path === "/auth/callback/google" && request.method === "GET"))) {
    return privateResponse(response);
  }
  const denied = () => privateResponse(request.method === "GET" && !path.startsWith("/api/")
    ? NextResponse.redirect(new URL("/auth/sign-in?state=required", preview!.origin))
    : new NextResponse("Founder sign-in required", { status: 403 }));
  const config = authConfig();
  if (!config || !request.cookies.getAll().some(({ name }) =>
    name === sessionCookieName || name.startsWith(sessionCookieName + "."))) return preview ? denied() : response;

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
  if (preview) {
    const user = await client.auth.getUser().then(result => result.error ? null : result.data.user).catch(() => null);
    if (!user || user.is_anonymous || user.id !== preview.owner) return denied();
    return privateResponse(response);
  }
  // Refresh before session-aware rendering. Pages and actions validate identity independently.
  await client.auth.getSession().catch(() => undefined);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|brand/|ocr/|favicon.ico).*)"],
};
