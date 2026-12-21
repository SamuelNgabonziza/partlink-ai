import type { ReactNode } from "react";
import { requireAccount } from "../../../auth/server";
import { CataloguePrivacy } from "../../../components/catalogue-privacy";
import { VerifiedSessionNotice } from "../../../components/auth-form";
import "./catalogue.css";

export default async function CatalogueLayout({ children }: { children: ReactNode }) {
  const { user } = await requireAccount();
  return <main className="content catalogue-content" id="catalogue-content" tabIndex={-1}>
    <VerifiedSessionNotice owner={user.id} />
    <CataloguePrivacy key={user.id} owner={user.id}>{children}</CataloguePrivacy>
  </main>;
}
