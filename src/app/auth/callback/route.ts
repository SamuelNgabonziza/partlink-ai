import { redirect } from "next/navigation";
import { linkToken } from "../../../auth/input";
import { serverAuth } from "../../../auth/server";

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code");
  if (!linkToken(code)) redirect("/auth/verify?state=invalid-link");
  const auth = await serverAuth(true);
  if (!auth) redirect("/auth/sign-in?state=unavailable");
  let destination = "/auth/verify?state=invalid-link";
  try {
    const { data, error } = await auth.client.auth.exchangeCodeForSession(code);
    if (!error && data.session) {
      auth.markSession();
      if ("redirectType" in data && data.redirectType === "recovery") {
        await auth.markRecovery(data.session.access_token);
        destination = "/auth/reset";
      } else {
        auth.clearRecovery();
        destination = "/account";
      }
    }
  } catch {
    destination = "/auth/sign-in?state=unavailable";
  }
  redirect(destination);
}
