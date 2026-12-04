import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { saveProfile, signOut } from "../../auth/actions";
import { experience } from "../../auth/input";
import { profileFields } from "../../auth/profile-fields";
import { accountProfile, requireAccount } from "../../auth/server";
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

  return <AuthShell title="Your account" description="Manage your profile and workspace preferences." workspace>
    <VerifiedSessionNotice owner={user.id} />
    {state === "saved" && <p role="status" className="auth-message">Profile saved.</p>}
    {state === "password-updated" && <p role="status" className="auth-message">Password updated.</p>}
    <details className="account-menu">
      <summary>Account menu</summary>
      <p className="account-email">{user.email}</p>
      <Link href="/account#profile" prefetch={false}>Edit profile</Link>
      <AuthForm sessionChange action={signOut} submit="Sign out" pending="Signing out…" secondary />
    </details>
    {record?.profile ? <>
      <p><Link className="button primary" href="/account/workspace" prefetch={false}>Open account workspace</Link></p>
      {selected && <p className="account-workspace">{workspaceHelp[selected]}{" "}
        {selected !== "supplier" && <Link className="account-workspace-link" href="/account/workspace#repair/identify" prefetch={false}>Identify a device</Link>}
      </p>}
      {selected === "supplier" && !record.supplierProfile && <p className="auth-message">Supplier sourcing access has not been provisioned for this account.</p>}
      <section id="profile" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profile</h2>
        <AuthForm action={saveProfile}
          fields={profileFields(user.user_metadata, record.profile.display_name, record.supplierProfile?.trading_name)}
          submit="Save profile" pending="Saving profile…" />
      </section>
    </> : <p className="auth-message" role="alert">Your profile could not be loaded. Refresh this page to try again.</p>}
  </AuthShell>;
}
