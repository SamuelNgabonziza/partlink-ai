import Link from "next/link";
import type { AssistantResult } from "../assistant/contracts";
import { availabilityLabels, conditions } from "../supplier/inventory";
import { marketplacePath } from "../supplier/marketplace";
import { formatMoney } from "../workflow/quotation";

const reasonLabels = {
  "within-budget": "Within your stated budget",
  "lowest-returned-price": "Lowest listed price among these results",
  "reported-in-stock": "Supplier reports it is in stock",
};

export function AssistantMarketplaceResults({ result }: { result: NonNullable<AssistantResult["marketplace"]> }) {
  if (!result.offers.length) return null;
  return <section className="stack" aria-label={result.comparison ? "Published offer comparison" : "Published offers"}>
    {result.comparison && result.offers.length > 1 && <p className="hint">
      {new Set(result.offers.map(offer => offer.currency)).size > 1 ? "Compare prices within each currency." : "Compare listed prices, condition and reported availability below."}
    </p>}
    <ul className="assistant-grid marketplace-wide" style={{ listStyle: "none", padding: 0, margin: 0 }}>
      {result.offers.map(offer => <li className="assistant-card" key={offer.listing_id}>
        <h3><Link prefetch={false} href={marketplacePath + "/" + offer.listing_id}>{offer.component_name}</Link></h3>
        <p>{offer.manufacturer} · {offer.model} · <span translate="no">{offer.part_number}</span></p>
        <p><Link prefetch={false} href={marketplacePath + "/suppliers/" + offer.supplier_id}>{offer.supplier_name}</Link>
          {" · "}{offer.locality}, {offer.country_code}</p>
        <p><strong>{formatMoney(offer.price_minor, offer.currency)}</strong></p>
        <p>{conditions[offer.condition as keyof typeof conditions] ?? "Condition unconfirmed"} · {availabilityLabels[offer.availability as keyof typeof availabilityLabels] ?? "Availability unconfirmed"} (supplier-reported)</p>
        {result.highlights.filter(item => item.listingId === offer.listing_id).map(({ reason }) => <p className="hint" key={reason}>{reasonLabels[reason]}</p>)}
        <p className="hint">Independent fit is unconfirmed.</p>
      </li>)}
    </ul>
  </section>;
}
