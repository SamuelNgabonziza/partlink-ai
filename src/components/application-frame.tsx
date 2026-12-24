import { Suspense, type ReactNode } from "react";
import { accountProfile, currentAccount } from "../auth/server";
import { workspaceIdentity } from "../auth/workspace-identity";
import { AppearanceToggle } from "./appearance";
import { ApplicationLocation, ApplicationNavigation, ProfileReturnNotice } from "./application-navigation";
import { ProfileMenu } from "./profile-menu";
import "../app/application.css";

export async function ApplicationFrame({ children, label, chat = false }: { children: ReactNode; label?: string; chat?: boolean }) {
  const session = await currentAccount();
  if (!session) return children;
  const record = await accountProfile(session.auth.client, session.user);
  const identity = workspaceIdentity(session.user, record?.profile?.display_name);
  const experience = session.user.user_metadata?.account_experience;
  const isSupplier = Boolean(record?.roles.includes("supplier") || experience === "supplier");
  const isTechnician = !isSupplier && Boolean(record?.roles.includes("technician") || experience === "technician");
  const role = isSupplier ? "supplier" : isTechnician ? "technician" : "consumer";
  return <div className="application-frame">
    <a href="#application-content" className="skip-link">Skip to content</a>
    <ApplicationNavigation supplier={isSupplier} role={role} />
    <div className="application-main">
      {!chat && <header className="application-topbar">
        <ApplicationLocation label={label} />
        <div className="actions"><AppearanceToggle /><ProfileMenu identity={identity} avatar /></div>
      </header>}
      <div className="application-content" id="application-content" tabIndex={-1}>
        {!chat && <Suspense fallback={null}><ProfileReturnNotice /></Suspense>}{children}</div>
    </div>
  </div>;
}
