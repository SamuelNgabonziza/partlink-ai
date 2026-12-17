import { Suspense } from "react";
import { MarketplaceSearch } from "./search";
import { MarketplaceLoading } from "./marketplace-loading";
import { marketplacePath, type SearchParams } from "../../supplier/marketplace";

export default async function Marketplace({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  return <Suspense fallback={<MarketplaceLoading />}><MarketplaceSearch params={params} path={marketplacePath} /></Suspense>;
}
