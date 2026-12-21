import Image from "next/image";
import { marketplacePhotoUrl, publishedPhotoIds } from "../../../database/marketplace-photos";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Package, ShieldCheck } from "lucide-react";
import { AuthShell } from "../../../components/auth-shell";
import { Feedback, Panel } from "../../../components/ui";
import { authConfig } from "../../../auth/config";
import { evidenceForImport } from "../../../catalogue/import-evidence";
import { MarketplaceCompatibility } from "../../../components/marketplace-compatibility";
import { readReviewedContext } from "../../../database/reverse-sourcing";
import { currentWorkspaceIdentity } from "../../../auth/server";
import { marketplaceQuoteEnabled } from "../../../database/commercial-quotations";
import { quotationPath } from "../../../workflow/commercial-quotation";
import { getMarketplaceOffer } from "../../../database/marketplace";
import { availabilityLabels, conditions } from "../../../supplier/inventory";
import { marketplacePath, marketplaceSpecLabels } from "../../../supplier/marketplace";
import { uuid } from "../../../sync/contracts";
import { formatMoney, isCurrency } from "../../../workflow/quotation";

export default async function MarketplaceProduct({ params }: { params: Promise<{ listing: string }> }) {
  const { listing } = await params;
  if (!uuid(listing)) notFound();
  const offer = await getMarketplaceOffer(listing).catch(() => undefined);
  if (offer === null) notFound();
  if (!offer) return <AuthShell wide title="Supplier offer" description="Published part and availability details."><Feedback error>Offer details could not be loaded. Refresh to try again.</Feedback></AuthShell>;
  const facts = Object.entries(offer.specifications);
  const config = authConfig();
  const [identity, acceptsQuote, reviewed] = await Promise.all([currentWorkspaceIdentity(),
    marketplaceQuoteEnabled(listing).catch(() => false), config
    ? readReviewedContext(config.url, { training: false }, AbortSignal.timeout(3000)).catch(() => undefined)
    : undefined]);
  const evidence = reviewed && evidenceForImport({ manufacturer: offer.manufacturer, model: offer.model,
    partNumber: offer.part_number, category: offer.category.toLowerCase() }, reviewed.catalogue);
  const photos = await publishedPhotoIds([offer.listing_id]);
  return <AuthShell wide title={offer.component_name} description={offer.manufacturer + " · " + offer.model} identity={identity}>
    <div className="stack marketplace">
      <Link href={marketplacePath} prefetch={false}>Back to marketplace</Link>
      <div className="marketplace-detail">
      <figure className="market-detail-media">{photos.has(offer.listing_id) ?
        <Image src={marketplacePhotoUrl(offer.listing_id)} alt={offer.component_name} width={700} height={440} unoptimized className="market-product-photo" /> :
        <div className="market-no-photo"><Package size={38} aria-hidden /> No supplier photo published</div>}</figure>
      <Panel title="Published offer" icon={Package}>
        <dl className="marketplace-facts">
          <div><dt>Part number</dt><dd translate="no">{offer.part_number}</dd></div>
          <div><dt>Category</dt><dd>{offer.category}</dd></div>
          <div><dt>Condition</dt><dd>{conditions[offer.condition as keyof typeof conditions]}</dd></div>
          <div><dt>Selling price</dt><dd className="market-price">{isCurrency(offer.currency) && formatMoney(offer.price_minor, offer.currency)}</dd></div>
          <div><dt>Supplier-reported availability</dt><dd>{availabilityLabels[offer.availability as keyof typeof availabilityLabels]}</dd></div>
          <div><dt>Last updated</dt><dd><time dateTime={offer.updated_at}>{new Intl.DateTimeFormat("en-UG", {
            dateStyle: "medium", timeZone: "Africa/Kampala",
          }).format(new Date(offer.updated_at))}</time></dd></div>
          <div><dt>Verified supplier</dt><dd><Link href={marketplacePath + "/suppliers/" + offer.supplier_id}
            prefetch={false}>{offer.supplier_name}</Link></dd></div>
          <div><dt>Public business location</dt><dd>{offer.locality}, {offer.country_code}</dd></div>
        </dl>
        {acceptsQuote && <Link className="button primary" href={quotationPath + "?listing=" + listing} prefetch={false}>Request a supplier quotation</Link>}
        {identity && <p><Link href={quotationPath} prefetch={false}>Your marketplace quotations</Link></p>}
        <p className="hint">Confirm price and stock with the supplier before ordering. Viewing an offer or drafting a request does not reserve stock.</p>
      </Panel>
      </div>
      <Panel title="Compatibility evidence" icon={ShieldCheck}>
        <p>{offer.supplier_declares_fit ? "The supplier declares fit for the listed device." : "The supplier has made no fit declaration."}</p>
        {evidence && reviewed ? <MarketplaceCompatibility evidence={evidence} asOf={reviewed.date} /> :
          <p>Independent compatibility is unconfirmed. No matching reviewed evidence was available for this offer.</p>}
        {facts.length ? <details className="disclosure"><summary>Published specifications</summary>
          <dl className="marketplace-facts">{facts.map(([key, value]) => <div key={key}>
            <dt>{marketplaceSpecLabels[key as keyof typeof marketplaceSpecLabels]}</dt><dd>{value}</dd></div>)}</dl>
        </details> : <p>No public specifications were supplied.</p>}
        <div className="actions">
          {["keyboard", "touchpad"].includes(offer.category.toLowerCase()) &&
            <Link className="button primary" href={"/account/sourcing?new=1&listing=" + listing} prefetch={false}>Draft a sourcing request</Link>}
          <Link href={(identity ? "/account/workspace" : "/guest") + "#repair/identify"} prefetch={false}>Start a device check</Link>
        </div>
        <p className="hint">Authorized technicians can prepare private keyboard or touchpad requests. Accepted replies can be opened in RepairIQ.</p>
      </Panel>
    </div>
  </AuthShell>;
}
