import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAccount } from "../../../auth/server";
import { AccountWorkspace } from "../../../components/account-workspace";

export const metadata: Metadata = { title: "Account workspace | PartLink AI" };

export default async function AccountWorkspacePage() {
  const { auth, user } = await requireAccount();
  if (user.is_anonymous) redirect("/auth/sign-in?state=required");
  const { data, error } = await auth.client.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle();
  if (error) return <main className="content"><h1>Account workspace</h1>
    <p role="alert">Your profile could not be loaded. Refresh this page to try again.</p>
    <Link href="/" prefetch={false}>Open the guest workspace</Link></main>;
  if (!data) redirect("/onboarding");
  return <AccountWorkspace key={user.id} owner={user.id} account={user.email ?? data.display_name} />;
}
