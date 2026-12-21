import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Cpu } from "lucide-react";
import { currentWorkspaceIdentity } from "../auth/server";
import type { WorkspaceIdentity } from "../auth/workspace-identity";
import { Brand } from "./brand";
import { AuthAppearance } from "./auth-form";
import { ProfileMenu } from "./profile-menu";
import "../app/auth.css";

export async function AuthShell({ title, description, children, identity: suppliedIdentity, showWorkspaceLink = true, wide = false }: {
  title: string; description: string; children: ReactNode; identity?: WorkspaceIdentity | null; showWorkspaceLink?: boolean; wide?: boolean;
}) {
  const identity = suppliedIdentity === undefined ? await currentWorkspaceIdentity() : suppliedIdentity;
  return <div className={wide ? "auth-layout auth-wide" : "auth-layout"}>
    <a className="auth-skip" href="#auth-main">Skip to content</a>
    <header className="auth-header">
      <Link href="/about" prefetch={false} aria-label="PartLink AI product home"><Brand /></Link>
      <div className="actions auth-header-actions">
        {identity && <ProfileMenu identity={identity} />}
        <AuthAppearance />
      </div>
    </header>
    <main className="auth-main" id="auth-main" tabIndex={-1}>
      {!wide && <aside className="auth-story">
        <Cpu size={36} strokeWidth={1.45} aria-hidden />
        <p className="auth-story-title">Keep repairs moving.</p>
        <p>Save your devices and estimates, pick up repairs in progress and manage your account preferences.</p>
      </aside>}
      <div className="auth-card">
        {showWorkspaceLink && <Link className="auth-back" href={identity ? "/account/workspace" : "/guest"} prefetch={false}><ArrowLeft size={16} aria-hidden />
          {identity ? "Open workspace" : "Continue to workspace"}
        </Link>}
        <div className="page-heading"><h1>{title}</h1>
          <p className="auth-description">{description}</p></div>
        {children}
      </div>
    </main>

  </div>;
}
