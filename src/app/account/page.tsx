import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { saveProfile } from "../../auth/actions";
import { founderPreview } from "../../auth/founder-preview.mjs";
import { profileFields } from "../../auth/profile-fields";
import { accountProfile, requireAccount } from "../../auth/server";
import { workspaceIdentity } from "../../auth/workspace-identity";
import { AuthForm, VerifiedSessionNotice } from "../../components/auth-form";
import { AuthShell } from "../../components/auth-shell";

export const metadata: Metadata = { title: "Your account | PartLink AI" };

export default async function AccountPage({ searchParams }: {
  searchParams: Promise<{ state?: string }>;
}) {
  const { auth, user } = await requireAccount();
  const record = await accountProfile(auth.client, user);
  if (record && !record.profile) redirect("/onboarding");
  const { state } = await searchParams;
  const readOnly = Boolean(founderPreview(process.env));

  return <AuthShell title="Account settings" description="Manage your profile."
    identity={workspaceIdentity(user, record?.profile?.display_name)} showWorkspaceLink={false}>
    <VerifiedSessionNotice owner={user.id} />
    {state === "saved" && <p role="status" className="auth-message">Profile saved.</p>}
    {state === "password-updated" && <p role="status" className="auth-message">Password updated.</p>}
    {user.email && <p className="account-email">{user.email}</p>}
    {record?.profile ? <>
      <p><Link className="button secondary" href="/account/workspace" prefetch={false}>Open account workspace</Link></p>
      <section id="profile" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profile</h2>
        {readOnly ? <p role="status">Profile editing is disabled in this read-only founder Preview.</p> : <AuthForm action={saveProfile}
          fields={profileFields(user.user_metadata, record.profile.display_name, record.supplierProfile?.trading_name)}
          submit="Save profile" pending="Saving profile…" />}
      </section>
    </> : <p className="auth-message" role="alert">Your profile could not be loaded. Refresh this page to try again.</p>}
  </AuthShell>;
}
