import { notFound } from "next/navigation";
import { AuthShell } from "../../../../components/auth-shell";
import { Feedback } from "../../../../components/ui";
import { getMarketplaceSupplier } from "../../../../database/marketplace";
import { marketplacePath, type SearchParams } from "../../../../supplier/marketplace";
import { uuid } from "../../../../sync/contracts";
import { MarketplaceSearch } from "../../search";

export default async function SupplierOffers({ params, searchParams }: {
  params: Promise<{ supplier: string }>; searchParams: Promise<SearchParams>;
}) {
  const { supplier } = await params;
  if (!uuid(supplier)) notFound();
  const details = await getMarketplaceSupplier(supplier).catch(() => undefined);
  if (details === null) notFound();
  if (!details) return <AuthShell wide title="Verified supplier" description="Published supplier business details."><Feedback error>The supplier page could not be loaded. Refresh to try again.</Feedback></AuthShell>;
  return <MarketplaceSearch params={{ ...await searchParams, supplier }} path={marketplacePath + "/suppliers/" + supplier} supplier={details} />;
}
