import "server-only";

import { redirect } from "next/navigation";
import { googleSignInEnabled } from "./config";
import { linkToken } from "./input";
import { founderPreview } from "./founder-preview.mjs";
import { dashboardPath } from "./destination";
import { serverAuth, signedInDestination } from "./server";

export async function finishAuthCallback(request: Request, provider: "email" | "google") {
  const google = provider === "google";
  const invalid = google ? "/auth/sign-in?state=google-incomplete" : "/auth/verify?state=invalid-link";
  const code = new URL(request.url).searchParams.get("code");
  if (google ? !googleSignInEnabled() : !linkToken(code)) redirect(invalid);
  const auth = await serverAuth(true);
  if (!auth) redirect("/auth/sign-in?state=unavailable");
  const next = google ? auth.takeGoogleDestination() : dashboardPath;
  const flowId = google ? auth.takeGoogleFlow() : undefined;
  if (!linkToken(code) || (google && !linkToken(flowId))) redirect(invalid);
  let destination = invalid;
  try {
    const { data, error } = await auth.client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    const preview = founderPreview(process.env);
    if (!error && data.session && preview && data.user?.id !== preview.owner) {
      await auth.client.auth.signOut({ scope: "local" });
    } else if (!error && data.session) {
      auth.markSession();
      if (!google && "redirectType" in data && data.redirectType === "recovery") {
        await auth.markRecovery(data.session.access_token);
        destination = "/auth/reset";
      } else {
        auth.clearRecovery();
        destination = data.user ? await signedInDestination(auth.client, data.user, next) : dashboardPath;
      }
    }
  } catch {
    destination = "/auth/sign-in?state=unavailable";
  }
  redirect(destination);
}
