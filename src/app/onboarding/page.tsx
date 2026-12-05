import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { saveProfile } from "../../auth/actions";
import { profileFields } from "../../auth/profile-fields";
import { accountProfile, requireAccount } from "../../auth/server";
import { workspaceIdentity } from "../../auth/workspace-identity";
import { AuthForm, VerifiedSessionNotice } from "../../components/auth-form";
import { AuthShell } from "../../components/auth-shell";

export const metadata: Metadata = { title: "Set up your profile | PartLink AI" };

export default async function OnboardingPage() {
  const { auth, user } = await requireAccount();
  const record = await accountProfile(auth.client, user);
  if (record?.profile) redirect("/account");

  return <AuthShell title="Set up your profile"
    description="Choose how you work with PartLink AI. Your guest devices and repairs stay on this device."
    identity={workspaceIdentity(user)} showWorkspaceLink={false}>
    <VerifiedSessionNotice owner={user.id} />
    {record ? <AuthForm action={saveProfile} fields={profileFields(user.user_metadata)} submit="Save profile" pending="Saving profile…" />
      : <p className="auth-message" role="alert">Your profile could not be loaded. Refresh this page to try again.</p>}
    <p className="auth-links"><Link href="/guest" prefetch={false}>Set up later and continue as guest</Link></p>
  </AuthShell>;
}
