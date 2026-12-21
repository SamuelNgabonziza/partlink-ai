"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { founderPreview } from "./founder-preview.mjs";
import { applicationDestination, dashboardPath } from "./destination";
import { accountProfile, serverAuth, signedInDestination, verifiedUser } from "./server";
import { googleCallbackPath, googleSignInEnabled } from "./config";
import {
  componentInterest, confirmationType, displayName, emailAddress, experience, formText,
  linkToken, validPassword, type FormState,
} from "./input";

const unavailable = { error: "Account service is temporarily unavailable. Try again in a moment." };
const expired = { error: "Your session has expired. Sign in again to continue." };
const googleUnavailable = { error: "Google Sign-In is temporarily unavailable. Try again or sign in with email." };

function connectionError(error: { status: number | undefined }) {
  return !error.status || error.status >= 500;
}

export async function signIn(_state: FormState, form: FormData): Promise<FormState> {
  const email = emailAddress(formText(form, "email"));
  const password = formText(form, "password");
  if (!email) return { error: "Enter a valid email address.", field: "email" };
  if (!validPassword(password, 1)) return { error: "Enter your password.", field: "password" };
  const auth = await serverAuth(true);
  if (!auth) return unavailable;
  let destination = dashboardPath;
  try {
    const { data, error } = await auth.client.auth.signInWithPassword({ email, password });
    if (error || !data.session) {
      if (error && connectionError(error)) return unavailable;
      return { error: "We couldn’t sign you in. Check your details or verify your email." };
    }
    const preview = founderPreview(process.env);
    if (preview && data.user?.id !== preview.owner) {
      await auth.client.auth.signOut({ scope: "local" });
      return { error: "This evaluation is limited to the designated founder account." };
    }
    // Rotate a short-lived session while the action can still send its cookies to the browser.
    const { data: current, error: sessionError } = await auth.client.auth.getSession();
    if (sessionError || !current.session) return unavailable;
    auth.clearRecovery();
    auth.markSession();
    if (data.user) destination = await signedInDestination(auth.client, data.user, applicationDestination(form.get("next")));
  } catch {
    return unavailable;
  }
  redirect(destination);
}

export async function signInWithGoogle(_state: FormState, form: FormData): Promise<FormState> {
  if (!googleSignInEnabled()) return googleUnavailable;
  const auth = await serverAuth(true);
  if (!auth) return googleUnavailable;
  let destination: URL;
  try {
    const callback = auth.origin + googleCallbackPath;
    const { data, error } = await auth.client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callback } });
    if (error || !data.url || !linkToken(data.flowId)) return googleUnavailable;
    destination = new URL(data.url);
    if (destination.origin !== auth.supabaseOrigin || destination.pathname !== "/auth/v1/authorize" ||
        destination.username || destination.password || destination.searchParams.get("provider") !== "google" ||
        destination.searchParams.get("redirect_to") !== callback) return googleUnavailable;
    auth.markGoogleFlow(data.flowId, applicationDestination(form.get("next")));
  } catch {
    return googleUnavailable;
  }
  redirect(destination.href);
}

export async function signUp(_state: FormState, form: FormData): Promise<FormState> {
  const email = emailAddress(formText(form, "email"));
  const password = formText(form, "password");
  const selected = experience(formText(form, "experience"));
  if (!email) return { error: "Enter a valid email address.", field: "email" };
  if (!validPassword(password)) return { error: "Use at least 8 characters and at most 72 bytes.", field: "password" };
  if (!selected) return { error: "Choose an account type.", field: "experience" };
  const auth = await serverAuth(true);
  if (!auth) return unavailable;
  try {
    const { data, error } = await auth.client.auth.signUp({
      email, password, options: {
        data: { account_experience: selected },
        emailRedirectTo: auth.origin + "/auth/callback",
      },
    });
    if (error?.code === "weak_password") return { error: "Choose a stronger password.", field: "password" };
    if (error && connectionError(error)) return unavailable;
    if (data.session) {
      // Surface configuration drift if the project unexpectedly skips email confirmation.
      await auth.client.auth.signOut({ scope: "local" });
      return unavailable;
    }
  } catch {
    return unavailable;
  }
  redirect("/auth/verify");
}

async function requestEmail(form: FormData, recovery: boolean): Promise<FormState> {
  const email = emailAddress(formText(form, "email"));
  if (!email) return { error: "Enter a valid email address.", field: "email" };
  const auth = await serverAuth(true);
  if (!auth) return unavailable;
  try {
    const callback = auth.origin + "/auth/callback";
    const { error } = recovery
      ? await auth.client.auth.resetPasswordForEmail(email, { redirectTo: callback })
      : await auth.client.auth.resend({ type: "signup", email, options: { emailRedirectTo: callback } });
    if (error && connectionError(error)) return unavailable;
  } catch {
    return unavailable;
  }
  redirect(recovery ? "/auth/verify?kind=recovery" : "/auth/verify?sent=1");
}

export async function resend(_state: FormState, form: FormData): Promise<FormState> {
  return requestEmail(form, false);
}

export async function forgotPassword(_state: FormState, form: FormData): Promise<FormState> {
  return requestEmail(form, true);
}

export async function confirmEmail(_state: FormState, form: FormData): Promise<FormState> {
  const token_hash = formText(form, "token");
  const type = confirmationType(formText(form, "type"));
  if (!type || !linkToken(token_hash)) return { error: "This link is invalid. Request a new email." };
  const auth = await serverAuth(true);
  if (!auth) return unavailable;
  try {
    const { data, error } = await auth.client.auth.verifyOtp({ token_hash, type });
    if (error || !data.session) {
      if (error && connectionError(error)) return unavailable;
      return { error: "This link has expired or was already used. Request a new email." };
    }
    auth.markSession();
    if (type === "recovery") await auth.markRecovery(data.session.access_token);
    else auth.clearRecovery();
  } catch {
    return unavailable;
  }
  redirect(type === "recovery" ? "/auth/reset" : dashboardPath);
}

export async function resetPassword(_state: FormState, form: FormData): Promise<FormState> {
  const password = formText(form, "password");
  if (!validPassword(password)) return { error: "Use at least 8 characters and at most 72 bytes.", field: "password" };
  if (password !== formText(form, "confirmation")) return { error: "The passwords must match.", field: "confirmation" };
  const auth = await serverAuth(true);
  if (!auth) return unavailable;
  try {
    const { user, unavailable: offline } = await verifiedUser(auth);
    if (offline) return unavailable;
    if (!user || !await auth.hasRecovery()) return { error: "Request a new password reset link to continue." };
    const { error } = await auth.client.auth.updateUser({ password });
    if (error) return connectionError(error) ? unavailable : {
      error: "Choose a strong password that you haven’t used for this account.",
      field: "password",
    };
    auth.clearRecovery();
  } catch {
    return unavailable;
  }
  redirect(dashboardPath + "?status=password-updated");
}

export async function signOut(): Promise<FormState> {
  const auth = await serverAuth(true);
  if (!auth) return unavailable;
  try {
    const { error } = await auth.client.auth.signOut({ scope: "local" });
    if (error) return unavailable;
    auth.clearRecovery();
    auth.clearSessionMarker();
  } catch {
    return unavailable;
  }
  redirect("/auth/sign-in?state=signed-out");
}

export async function saveProfile(_state: FormState, form: FormData): Promise<FormState> {
  if (founderPreview(process.env)) return { error: "This founder Preview is read-only. Your profile was not saved." };
  const name = displayName(formText(form, "display_name"));
  const selected = experience(formText(form, "experience"));
  const interestValue = formText(form, "component_interest");
  const interest = componentInterest(interestValue);
  if (!name) return { error: "Enter a display name between 1 and 100 characters.", field: "display_name" };
  if (!selected) return { error: "Choose an account type.", field: "experience" };
  if (selected === "supplier" && interestValue && !interest) {
    return { error: "Choose a component category from the list.", field: "component_interest" };
  }
  const auth = await serverAuth(true);
  if (!auth) return unavailable;
  try {
    const { user, unavailable: offline } = await verifiedUser(auth);
    if (!user) return offline ? unavailable : expired;
    const current = await accountProfile(auth.client, user);
    if (!current) return unavailable;
    const requestedTradingName = form.get("trading_name");
    const tradingName = typeof requestedTradingName === "string" ? displayName(requestedTradingName, 160) : "";
    if (requestedTradingName !== null && !current.supplierProfile) return { error: "Supplier profile access is unavailable." };
    if (requestedTradingName !== null && !tradingName) {
      return { error: "Enter a business name between 1 and 160 characters.", field: "trading_name" };
    }
    const result = current.profile
      ? await auth.client.from("profiles").update({ display_name: name }).eq("user_id", user.id).select("display_name").single()
      : await auth.client.from("profiles").insert({ display_name: name }).select("display_name").single();
    if (result.error) return { error: "The profile could not be saved. Try again." };
    if (tradingName && tradingName !== current.supplierProfile?.trading_name) {
      const supplier = await auth.client.from("supplier_profiles").update({ trading_name: tradingName })
        .eq("user_id", user.id).select("trading_name").single();
      if (supplier.error) return { error: "Display name saved. The business name could not be updated." };
    }
    const updatedInterest = selected === "supplier" ? interest ?? null : null;
    if (selected !== user.user_metadata.account_experience || updatedInterest !== (user.user_metadata.component_interest ?? null)) {
      const { error } = await auth.client.auth.updateUser({ data: { account_experience: selected, component_interest: updatedInterest } });
      if (error) return { error: "Display name saved. The account preferences could not be updated." };
    }
  } catch {
    return unavailable;
  }
  for (const path of ["/about", "/guest", "/account", "/account/workspace"]) revalidatePath(path);
  const next = applicationDestination(form.get("next"));
  const [pathname, hash] = next.split("#");
  redirect(pathname + "?status=profile-saved" + (hash ? "#" + hash : ""));
}
