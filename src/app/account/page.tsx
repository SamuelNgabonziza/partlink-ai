import type { Metadata } from "next";
import Link from "next/link";
import { Database, ShieldCheck, Store, UserRound } from "lucide-react";
import { redirect } from "next/navigation";
import { saveProfile } from "../../auth/actions";
import { founderPreview } from "../../auth/founder-preview.mjs";
import { profileFields } from "../../auth/profile-fields";
import { accountProfile, requireAccount } from "../../auth/server";
import { workspaceIdentity } from "../../auth/workspace-identity";
import { AuthForm, VerifiedSessionNotice } from "../../components/auth-form";
import { Feedback, Panel } from "../../components/ui";
import { applicationDestination } from "../../auth/destination";
import { AuthShell } from "../../components/auth-shell";

export const metadata: Metadata = { title: "Your account | PartLink AI" };

export default async function AccountPage({ searchParams }: {
  searchParams: Promise<{ state?: string; next?: string }>;
}) {
  const { auth, user } = await requireAccount();
  const record = await accountProfile(auth.client, user);
  if (record && !record.profile) redirect("/onboarding");
  const { state, next } = await searchParams;
  const readOnly = Boolean(founderPreview(process.env));

  return <AuthShell title="Account settings" description="Manage your profile."
    identity={workspaceIdentity(user, record?.profile?.display_name)} showWorkspaceLink={false}>
    <VerifiedSessionNotice owner={user.id} />
    {state === "saved" && <p role="status" className="auth-message">Profile saved.</p>}
    {state === "password-updated" && <p role="status" className="auth-message">Password updated.</p>}
    {record?.profile ? <div className="settings-grid">
      <div className="settings-profile" id="profile">
        <Panel title="Profile" icon={UserRound} description="Edit your display name and workspace preferences.">
          {readOnly ? <Feedback>Profile editing is disabled in this read-only founder Preview.</Feedback> : <AuthForm action={saveProfile}
            hidden={{ next: applicationDestination(next) }}
            fields={profileFields(user.user_metadata, record.profile.display_name, record.supplierProfile?.trading_name)}
            submit="Save profile" pending="Saving profile…" />}
        </Panel>
      </div>
      <div className="stack">
        <Panel title="Account security" icon={ShieldCheck}>
          {user.email && <p className="account-email">{user.email}</p>}
          <Link href="/auth/forgot" prefetch={false}>Request a password reset</Link>
        </Panel>
        <Panel title="Preferences and data" icon={Database}>
          <ul className="settings-links">
            <li><Link href="/account/workspace#settings" prefetch={false}>Appearance, sync and repair defaults</Link></li>
            <li><Link href="/account/workspace#history" prefetch={false}>Saved devices and repairs</Link></li>
            <li><Link href="/assistant" prefetch={false}>PartLink AI preferences and chats</Link></li>
          </ul>
        </Panel>
        <Panel title="Selling on PartLink" icon={Store}>
          <Link href="/account/supplier" prefetch={false}>Supplier business profile and verification</Link>
        </Panel>
      </div>
    </div> : <Feedback error>Your profile could not be loaded. Refresh this page to try again.</Feedback>}
  </AuthShell>;
}
