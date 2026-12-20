import "server-only";

import { createHash } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Database } from "../database/database.generated";
import { authConfig, googleCallbackPath, sessionCookieName, sessionCookieOptions } from "./config";
import { founderPreview, previewSupabaseRequest } from "./founder-preview.mjs";
import { applicationDestination } from "./destination";
import { workspaceIdentity } from "./workspace-identity";

const recoveryCookie = "partlink-recovery";
const googleFlowCookie = "partlink-google-flow";
const googleNextCookie = "partlink-google-next";

export async function serverAuth(mutable = false) {
  const config = authConfig();
  if (!config) return;
  const jar = await cookies();
  const preview = founderPreview(process.env);
  const options = sessionCookieOptions(config.origin);
  const client = createServerClient<Database>(config.url, config.key, {
    cookieOptions: { name: sessionCookieName, ...options },
    global: { fetch: (input, init) => {
      if (preview) {
        const url = new URL(input instanceof Request ? input.url : String(input));
        const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
        if (url.origin !== config.url || !previewSupabaseRequest(url.pathname, method, url.searchParams.get("grant_type"))) {
          return Promise.resolve(new Response(JSON.stringify({ code: "42501", message: "Founder Preview is read-only." }),
            { status: 403, headers: { "Content-Type": "application/json" } }));
        }
      }
      return fetch(input, { ...init, cache: "no-store" });
    } },
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        // The proxy rotates cookies for pages. Actions and route handlers can write directly.
        if (mutable) for (const { name, value, options } of values) jar.set(name, value, options);
      },
    },
  });
  return {
    client,
    origin: config.origin,
    supabaseOrigin: config.url,
    hasSession: jar.getAll().some(({ name }) =>
      name === sessionCookieName || name.startsWith(sessionCookieName + ".")),
    hadSession: jar.has("partlink-had-session"),
    markSession() {
      jar.set("partlink-had-session", "1", { ...options, maxAge: 60 * 60 * 24 * 30 });
    },
    clearSessionMarker() {
      jar.set("partlink-had-session", "", { ...options, maxAge: 0 });
    },
    markGoogleFlow(flowId: string, next: string) {
      jar.set(googleFlowCookie, flowId, { ...options, path: googleCallbackPath, maxAge: 10 * 60 });
      jar.set(googleNextCookie, applicationDestination(next), { ...options, path: googleCallbackPath, maxAge: 10 * 60 });
    },
    takeGoogleFlow() {
      const flow = jar.get(googleFlowCookie)?.value;
      if (flow) jar.set(googleFlowCookie, "", { ...options, path: googleCallbackPath, maxAge: 0 });
      return flow;
    },
    takeGoogleDestination() {
      const next = jar.get(googleNextCookie)?.value;
      jar.set(googleNextCookie, "", { ...options, path: googleCallbackPath, maxAge: 0 });
      return applicationDestination(next);
    },
    async markRecovery(accessToken: string) {
      jar.set(recoveryCookie, recoveryMarker(accessToken), { ...options, maxAge: 10 * 60 });
    },
    clearRecovery() {
      jar.set(recoveryCookie, "", { ...options, maxAge: 0 });
    },
    async hasRecovery() {
      const marker = jar.get(recoveryCookie)?.value;
      if (!marker) return false;
      // getSession reads the already-verified user's token only to bind the recovery form.
      const { data } = await client.auth.getSession();
      return Boolean(data.session && marker === recoveryMarker(data.session.access_token));
    },
  };
}

function recoveryMarker(accessToken: string) {
  return createHash("sha256").update(accessToken).digest("base64url");
}

export async function verifiedUser(auth: NonNullable<Awaited<ReturnType<typeof serverAuth>>>) {
  if (!auth.hasSession) return { user: null, unavailable: false };
  try {
    const { data, error } = await auth.client.auth.getUser();
    const preview = founderPreview(process.env);
    const user = preview && data.user?.id !== preview.owner ? null : data.user;
    return { user, unavailable: Boolean(error && (!error.status || error.status >= 500)) };
  } catch {
    return { user: null, unavailable: true };
  }
}

const accountSession = cache(async () => {
  const auth = await serverAuth();
  if (!auth) return null;
  const { user, unavailable } = await verifiedUser(auth);
  return { auth, user: user?.is_anonymous ? null : user, unavailable };
});

export async function currentAccount() {
  const session = await accountSession();
  return session?.user ? { auth: session.auth, user: session.user } : null;
}

export const currentWorkspaceIdentity = cache(async () => {
  const session = await currentAccount();
  if (!session) return null;
  const { auth, user } = session;
  const { data } = await auth.client.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle();
  return workspaceIdentity(user, data?.display_name);
});

export const requireAccount = cache(async () => {
  const session = await accountSession();
  if (!session) redirect("/auth/sign-in?state=unavailable");
  const { auth, user, unavailable } = session;
  if (!user) {
    const state = unavailable ? "unavailable" : auth.hasSession || auth.hadSession ? "expired" : "required";
    redirect("/auth/sign-in?state=" + state);
  }
  return { auth, user };
});

export async function signedInDestination(client: NonNullable<Awaited<ReturnType<typeof serverAuth>>>["client"], user: User, next: string) {
  const { data, error } = await client.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle();
  // On a read failure the destination can render its own retry state.
  return !error && !data?.display_name?.trim() ? "/onboarding?" + new URLSearchParams({ next }) : next;
}

export async function accountProfile(client: NonNullable<Awaited<ReturnType<typeof serverAuth>>>["client"], user: User) {
  const [profile, roles] = await Promise.all([
    client.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
    client.from("account_roles").select("role").eq("user_id", user.id),
  ]);
  if (profile.error || roles.error) return;
  const supplier = roles.data.some(({ role }) => role === "supplier");
  const supplierProfile = supplier
    ? await client.from("supplier_profiles").select("trading_name").eq("user_id", user.id).maybeSingle()
    : undefined;
  if (supplierProfile?.error) return;
  return {
    profile: profile.data,
    roles: roles.data.map(({ role }) => role),
    supplierProfile: supplierProfile?.data ?? null,
  };
}
