import type { ReactNode } from "react";
import { accountProfile, currentAccount } from "../auth/server";
import { workspaceIdentity } from "../auth/workspace-identity";
import { AppearanceToggle } from "./appearance";
import { ApplicationNavigation } from "./application-navigation";
import { ProfileMenu } from "./profile-menu";
import "../app/application.css";

export async function ApplicationFrame({ children, label }: { children: ReactNode; label?: string }) {
  const session = await currentAccount();
  if (!session) return children;
  const record = await accountProfile(session.auth.client, session.user);
  const identity = workspaceIdentity(session.user, record?.profile?.display_name);
  return <div className="application-frame">
    <a href="#application-content" className="skip-link">Skip to content</a>
    <ApplicationNavigation supplier={Boolean(record?.roles.includes("supplier"))} />
    <div className="application-main">
      <header className="application-topbar">
        <span>{label ?? "Workspace"}</span>
        <div className="actions"><AppearanceToggle /><ProfileMenu identity={identity} /></div>
      </header>
      <div className="application-content" id="application-content" tabIndex={-1}>{children}</div>
    </div>
  </div>;
}
