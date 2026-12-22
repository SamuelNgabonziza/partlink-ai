import Image from "next/image";
import Link from "next/link";
import { Package } from "lucide-react";
import type { MarketplaceResult } from "../database/marketplace";
import { marketplacePhotoUrl } from "../database/marketplace-photos";
import { marketplacePath } from "../supplier/marketplace";
import { availabilityLabels, conditions } from "../supplier/inventory";
import { formatMoney, isCurrency } from "../workflow/quotation";

export function MarketplaceCard({ offer, photo, recent, hidePhotos }: { offer: MarketplaceResult; photo: boolean; recent?: boolean; hidePhotos?: boolean }) {
  const href = marketplacePath + "/" + offer.listing_id;
  const Heading = recent ? "h3" : "h2";
  const availability = availabilityLabels[offer.availability as keyof typeof availabilityLabels] ?? "Availability unconfirmed";
  return <li className="marketplace-card">
    {hidePhotos ? null : photo ? <Link href={href} className="market-card-media" aria-label={"View " + offer.component_name} prefetch={false}>
      <Image src={marketplacePhotoUrl(offer.listing_id)} alt={offer.component_name} width={420} height={260} unoptimized className="market-product-photo" />
    </Link> : <div className="market-card-media market-no-photo"><Package size={26} aria-hidden /> No supplier photo</div>}
    <div className="market-card-body">
      {offer.match !== "search-result" && <span className="state-pill">{offer.match === "exact-identifier" ? "Exact part identifier match" : "Potential alternative"}</span>}
      <Heading><Link href={href} prefetch={false}>{offer.component_name}</Link></Heading>
      <p>{offer.manufacturer} · {offer.model} · <span translate="no">{offer.part_number}</span></p>
      <p className="market-price">{isCurrency(offer.currency) ? formatMoney(offer.price_minor, offer.currency) : "Price unavailable"}</p>
      <p><span className="state-pill">{availability}</span> <small>Supplier reported</small></p>
      <p><Link href={marketplacePath + "/suppliers/" + offer.supplier_id} prefetch={false}>{offer.supplier_name}</Link> · {offer.locality}, {offer.country_code}</p>
      <p className="hint">{conditions[offer.condition as keyof typeof conditions]} · {offer.supplier_declares_fit ? "Supplier-declared fit; independent fit unconfirmed" : "Compatibility unconfirmed"}</p>
    </div>
  </li>;
}
