import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { saveProfile } from "../../auth/actions";
import { experience } from "../../auth/input";
import { profileFields } from "../../auth/profile-fields";
import { accountProfile, requireAccount } from "../../auth/server";
import { workspaceIdentity } from "../../auth/workspace-identity";
import { AuthForm, VerifiedSessionNotice } from "../../components/auth-form";
import { AuthShell } from "../../components/auth-shell";

export const metadata: Metadata = { title: "Your account | PartLink AI" };

const workspaceHelp = {
  consumer: "Use PartVision to identify devices and PartGraph to check compatibility.",
  technician: "Use PartVision and PartGraph to confirm fit, then organize repairs and estimates in your workspace.",
  supplier: "Add your component interests to your profile. Sourcing access requires a supplier role and an invitation to each request.",
};

export default async function AccountPage({ searchParams }: {
  searchParams: Promise<{ state?: string }>;
}) {
  const { auth, user } = await requireAccount();
  const record = await accountProfile(auth.client, user);
  if (record && !record.profile) redirect("/onboarding");
  const { state } = await searchParams;
  const selected = experience(user.user_metadata.account_experience);

  return <AuthShell title="Your account" description="Manage your profile and workspace preferences."
    identity={workspaceIdentity(user, record?.profile?.display_name)} showWorkspaceLink={false}>
    <VerifiedSessionNotice owner={user.id} />
    {state === "saved" && <p role="status" className="auth-message">Profile saved.</p>}
    {state === "password-updated" && <p role="status" className="auth-message">Password updated.</p>}
    {user.email && <p className="account-email">{user.email}</p>}
    {record?.profile ? <>
      <p><Link className="button secondary" href="/account/workspace" prefetch={false}>Open account workspace</Link></p>
      {selected && <p className="account-workspace">{workspaceHelp[selected]}{" "}
        {selected !== "supplier" && <Link className="account-workspace-link" href="/account/workspace#repair/identify" prefetch={false}>Identify a device</Link>}
      </p>}
      {selected === "supplier" && !record.supplierProfile && <p className="auth-message">Supplier sourcing access has not been provisioned for this account.</p>}
      <p><Link href="/account/supplier" prefetch={false}>
        {selected === "supplier" || record.supplierProfile ? "Manage supplier business profile" : "Register a supplier business"}
      </Link></p>
      <p><Link href="/account/orders" prefetch={false}>Marketplace orders</Link></p>
      <p><Link href="/account/quotations" prefetch={false}>Marketplace quotations</Link></p>
      <section id="profile" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profile</h2>
        <AuthForm action={saveProfile}
          fields={profileFields(user.user_metadata, record.profile.display_name, record.supplierProfile?.trading_name)}
          submit="Save profile" pending="Saving profile…" />
      </section>
    </> : <p className="auth-message" role="alert">Your profile could not be loaded. Refresh this page to try again.</p>}
  </AuthShell>;
}
