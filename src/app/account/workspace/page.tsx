import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { accountProfile, requireAccount } from "../../../auth/server";
import { workspaceIdentity } from "../../../auth/workspace-identity";
import { AccountWorkspace } from "../../../components/account-workspace";
import { ProfileMenu } from "../../../components/profile-menu";
import { readWorkspaceCatalogue } from "../../../database/workspace-catalogue";
import { readDemoHandoff } from "../../../workflow/demo-handoff";
import { readSourcingHistory } from "../../../database/reverse-sourcing";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Account workspace | PartLink AI" };

export default async function AccountWorkspacePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { auth, user } = await requireAccount();
  const record = await accountProfile(auth.client, user);
  if (!record) return <main className="content"><h1>Account workspace</h1>
    <p role="alert">Your profile could not be loaded. Refresh this page to try again.</p>
    <Link href="/guest" prefetch={false}>Open the guest workspace</Link></main>;
  if (!record.profile) redirect("/onboarding");
  const identity = workspaceIdentity(user, record.profile.display_name);
  const workspaceLabel = identity.accountType && (identity.accountType !== "Supplier" || record.roles.includes("supplier"))
    ? identity.accountType + " workspace" : "Account workspace";
  const query = await searchParams;
  const catalogueContext = await readWorkspaceCatalogue();
  const initialRepair = catalogueContext.status === "fixture" ? readDemoHandoff(query) : undefined;
  const canSource = record.roles.includes("technician");
  const canSupply = record.roles.includes("supplier") && Boolean(record.supplierProfile);
  const sourcingHistory = canSource ? await readSourcingHistory(auth.client, user.id).catch(() => null) : null;
  return <>
    {query.status === "profile-saved" && <p role="status" className="auth-message">Profile saved.</p>}
    {query.status === "password-updated" && <p role="status" className="auth-message">Password updated.</p>}
    <AccountWorkspace catalogueContext={catalogueContext} key={user.id + JSON.stringify(initialRepair ?? null)} owner={user.id} account={user.email ?? identity.name} experience={identity.accountType}
    canSource={canSource} canSupply={canSupply} sourcingHistory={sourcingHistory}
    initialRepair={initialRepair}
    workspaceLabel={workspaceLabel}
    accountMenu={<ProfileMenu identity={identity} />} /></>;
}
