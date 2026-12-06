import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { accountProfile, requireAccount } from "../../../../auth/server";
import { evidenceForImport } from "../../../../catalogue/import-evidence";
import { createCatalogueRepository } from "../../../../database/catalogue";
import { getPrivatePart } from "../../../../database/private-catalogue";
import { PrivatePartGraph } from "../../../../components/private-part-graph";
import { uuid } from "../../../../sync/contracts";
import { catalogue } from "../../../../workflow/demo-catalogue";

export const metadata: Metadata = { title: "Private part check | PartLink AI" };

export default async function PrivatePartPage({ params }: { params: Promise<{ part: string }> }) {
  const { auth, user } = await requireAccount();
  const { part: id } = await params;
  if (!uuid(id)) notFound();
  const row = await getPrivatePart(auth.client, user.id, id).catch(() => undefined);
  if (row === undefined) return <p role="alert">Private catalogue storage is unavailable.</p>;
  if (!row) notFound();

  const synthetic = row.rights === "synthetic";
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const release = !synthetic && key ? await createCatalogueRepository(auth.supabaseOrigin, key).getCurrent() : null;
  const trusted = synthetic ? catalogue : release?.status === "ready" ? release.catalogue : null;
  const evidence = trusted ? evidenceForImport(row, trusted) : null;
  const profile = await accountProfile(auth.client, user);
  return <div className="stack">
    <Link href="/account/catalogue" prefetch={false}>Back to CatalogAI</Link>
    <PrivatePartGraph record={row} evidence={evidence} asOf={new Date().toISOString().slice(0, 10)}
      canSource={Boolean(profile?.roles.includes("technician"))}
      evidenceUnavailable={!synthetic && release?.status !== "ready" && release?.status !== "empty"} />
  </div>;
}
