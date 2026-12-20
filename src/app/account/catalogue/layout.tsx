import type { ReactNode } from "react";
import Link from "next/link";
import { currentWorkspaceIdentity, requireAccount } from "../../../auth/server";
import { Brand } from "../../../components/brand";
import { ProfileMenu } from "../../../components/profile-menu";
import { CataloguePrivacy } from "../../../components/catalogue-privacy";
import { VerifiedSessionNotice } from "../../../components/auth-form";
import { AppearanceToggle } from "../../../components/appearance";
import "./catalogue.css";

export default async function CatalogueLayout({ children }: { children: ReactNode }) {
  const { user } = await requireAccount();
  const identity = await currentWorkspaceIdentity();
  return <>
    <a className="skip-link" href="#catalogue-content">Skip to content</a>
    <header className="catalogue-nav">
      <Link href="/account/workspace" aria-label="PartLink AI workspace" prefetch={false}><Brand /></Link>
      <div className="actions">{identity && <ProfileMenu identity={identity} />}<AppearanceToggle /></div>
    </header>
    <main className="content catalogue-content" id="catalogue-content" tabIndex={-1}>
      <VerifiedSessionNotice owner={user.id} />
      <Link href="/account/workspace" prefetch={false}>Back to repair workspace</Link>
      <CataloguePrivacy key={user.id} owner={user.id}>{children}</CataloguePrivacy>
    </main>
  </>;
}
