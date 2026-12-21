import { evaluationNotice, frontierEvaluation } from "../../../auth/frontier-evaluation";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList, FileText } from "lucide-react";
import { accountProfile, currentWorkspaceIdentity, requireAccount } from "../../../auth/server";
import { AuthShell } from "../../../components/auth-shell";
import { CommercialQuoteForm } from "../../../components/commercial-quote-form";
import { PrintQuotationButton, QuotationPrintDocument } from "../../../components/quotation-print-document";
import { MarketOrderForm } from "../../../components/market-order-form";
import { orderPath, orderWindowClosed, type MarketOrder } from "../../../workflow/market-order";
import { SourcingEstimate } from "../../../components/sourcing-estimate";
import { Empty, Feedback, Panel } from "../../../components/ui";
import { marketplaceQuoteEnabled, readCommercialQuotes } from "../../../database/commercial-quotations";
import { getMarketplaceOffer } from "../../../database/marketplace";
import { uuid } from "../../../sync/contracts";
import { availabilityLabels } from "../../../supplier/inventory";
import { marketplacePath } from "../../../supplier/marketplace";
import {
  canAcceptCommercialQuote, commercialStates, currentQuote, quotationPath, quoteActivity,
  type CommercialRequest, type CommercialTerms, type QuoteAction,
} from "../../../workflow/commercial-quotation";
import { formatMoney } from "../../../workflow/quotation";
import { currencyAmount, quoteFromReply } from "../../../workflow/reverse-sourcing";
import "./quotations.css";

export const metadata = { title: "Marketplace quotations | PartLink AI", robots: { index: false, follow: false },
  referrer: "no-referrer" as const };
const time = (stamp: string) => new Intl.DateTimeFormat("en-UG", { dateStyle: "medium", timeStyle: "short",
  timeZone: "Africa/Kampala" }).format(new Date(stamp));
const fulfillmentLabel = (value: string) => value === "collection" ? "Collection" : "Delivery";
const availability = (value: string) => availabilityLabels[value as keyof typeof availabilityLabels] ?? "Unknown";

export default async function CommercialQuotes({ searchParams }: {
  searchParams: Promise<{ request?: string; listing?: string; estimate?: string }>;
}) {
  const { auth, user } = await requireAccount();
  const [params, identity, profile] = await Promise.all([searchParams, currentWorkspaceIdentity(), accountProfile(auth.client, user)]);
  if ((params.request !== undefined && !uuid(params.request)) || (params.listing !== undefined && !uuid(params.listing))) notFound();
  const { request, listing } = params;
  const [rows, offer, canRequest] = await Promise.all([
    listing && !request ? [] : readCommercialQuotes(auth.client, request).catch(() => null),
    listing && !request ? getMarketplaceOffer(listing).catch(() => null) : null,
    listing && !request ? marketplaceQuoteEnabled(listing).catch(() => false) : false,
  ]);
  const selected = request ? rows?.[0] : undefined;
  if (request && rows && !selected) notFound();
  const terms = selected && currentQuote(selected);
  const orderResult = selected?.state === "accepted" && selected.buyer
    ? await auth.client.rpc("read_market_orders", { p_request: selected.id }) : undefined;
  const orders = Array.isArray(orderResult?.data) ? orderResult.data as MarketOrder[] : null;

  return <AuthShell wide title="Marketplace quotations" description="Send requests and review agreed terms with your supplier."
    identity={identity}>
    <div className="commercial-quotes stack" data-quotation-workspace={selected ? "" : undefined}>
      {frontierEvaluation() && <Feedback>{evaluationNotice}</Feedback>}
      <nav className="actions" aria-label="Quotation navigation">
        {(listing || request) && <Link href={quotationPath} prefetch={false}>All quotations</Link>}
        <Link href={marketplacePath} prefetch={false}>Browse marketplace</Link>
        <Link href={orderPath} prefetch={false}>Marketplace orders</Link>
        {(profile?.roles.includes("technician") || profile?.roles.includes("supplier")) && <Link href="/account/sourcing" prefetch={false}>Sourcing requests</Link>}
      </nav>
      {!rows && <Feedback error>Your quotation records could not be loaded. Refresh to try again.</Feedback>}
      {listing && !request && (offer && canRequest ? <Panel title="Prepare a private request" icon={ClipboardList}
        description={offer.component_name + " · " + offer.part_number + " · " + offer.supplier_name}>
        <CommercialQuoteForm actor={user.id} requestId={randomUUID()} operationId={randomUUID()} action="draft" version={0}
          submit="Save private quotation draft" confirmation="I reviewed the requested part and terms.">
          <input type="hidden" name="listingId" value={offer.listing_id} />
          <div className="fields two">
            <label>Requested quantity<input name="quantity" type="number" min={1} max={999} required defaultValue={1} /></label>
            <FulfillmentSelect initial="delivery" />
            <label>Required by (optional)<input name="requiredBy" type="date" /></label>
          </div>
          <label>Additional requirements<textarea name="requirements" rows={3} maxLength={1200}
            placeholder="Describe relevant specifications or delivery needs. Use a general area, without an address." /></label>
          <p className="hint">Keep your name, address, serial numbers and contact details out of this request. It stays private until you choose to send it.</p>
        </CommercialQuoteForm>
      </Panel> : <Feedback error>The selected marketplace listing is unavailable.</Feedback>)}
      {!listing && !request && rows && <>
        <CompareResponses rows={rows} />
        <RequestQueue title="Your requests" rows={rows.filter(row => row.buyer)} />
        {(profile?.roles.includes("supplier") || rows.some(row => !row.buyer)) && <RequestQueue title="Supplier quotation inbox" rows={rows.filter(row => !row.buyer)} />}
      </>}
      {selected && (params.estimate === "1" && selected.buyer && selected.state === "accepted" && terms ?
        <>
          <Link prefetch={false} href={quotationPath + "?request=" + selected.id}>Back to accepted terms</Link>
          <SourcingEstimate initial={quoteFromReply({ quote_currency: terms.currency, quantity: terms.offeredQuantity },
            { currency: terms.currency, unit_price_minor: terms.unitMinor, transport_minor: terms.deliveryMinor })}
            identity={{ device: terms.model, partNumber: terms.partNumber, status: "provisional" }} />
        </> : <>
          <RequestDetail request={selected} actor={user.id} />
          {selected.state === "accepted" && selected.buyer && terms && <Panel title="Marketplace order">
            {!orders ? <Feedback error>Order status could not be loaded. Refresh to try again.</Feedback> :
              orders[0] ? <Link href={orderPath + "?order=" + orders[0].id} prefetch={false}>View order</Link> :
                frontierEvaluation() ? <p>Placing orders is paused during this evaluation.</p> :
                orderWindowClosed(terms.validUntil) ? <p>The order window for this quotation has expired.</p> :
                  <MarketOrderForm actor={user.id} id={selected.id} operation={randomUUID()} version={terms.quoteVersion}
                    action="place" label="Place order and reserve stock" confirmation="I confirm the accepted terms and want to reserve the parts." />}
          </Panel>}
        </>)}
    </div>
  </AuthShell>;
}

function RequestQueue({ title, rows }: { title: string; rows: CommercialRequest[] }) {
  return <Panel title={title} icon={ClipboardList}>
    {rows.length ? <ul className="item-list">{rows.map(row => <li key={row.id}>
      <span><strong>{row.partNumber}</strong><small>{row.supplierName}</small><span className="state-pill">{commercialStates[row.state]}</span>
        <small>{quoteActivity[row.activity]} · <time dateTime={row.activityAt}>{time(row.activityAt)}</time></small></span>
      <Link href={quotationPath + "?request=" + row.id} prefetch={false}>Open quotation <span className="sr-only">{row.partNumber}</span></Link>
    </li>)}</ul> : <Empty>No quotation activity yet. Requests and supplier replies will appear here.</Empty>}
  </Panel>;
}

function CompareResponses({ rows }: { rows: CommercialRequest[] }) {
  const comparable = rows.filter(row => row.buyer && row.comparison && (row.state === "quoted" || row.state === "accepted"));
  if (!comparable.length) return null;
  return <Panel title="Compare supplier responses" icon={FileText}
    description="Review quantities and currencies together. The totals are shown in the quoted currency.">
    <ul className="item-list">{comparable.map(row => {
      const offer = row.comparison!;
      return <li key={row.id}>
        <span><strong>{row.supplierName} · {row.partNumber}</strong><small>{commercialStates[row.state]} · {offer.offeredQuantity} units</small>
          <small>{formatMoney(offer.unitMinor, offer.currency)} each · {formatMoney(offer.deliveryMinor, offer.currency)} delivery</small>
          <small>Total {formatMoney(offer.totalMinor, offer.currency)}</small></span>
        <Link href={quotationPath + "?request=" + row.id} prefetch={false}>Review terms <span className="sr-only">for {row.partNumber}</span></Link>
      </li>;
    })}</ul>
  </Panel>;
}

function FulfillmentSelect({ initial, optional = false }: { initial?: string; optional?: boolean }) {
  return <label>Fulfillment method<select name="fulfillment" defaultValue={initial ?? ""} required={!optional}>
    {optional && <option value="">No proposed change</option>}
    <option value="delivery">Delivery</option><option value="collection">Collection</option>
  </select></label>;
}

function QuoteFacts({ terms, print = false }: { terms: CommercialTerms; print?: boolean }) {
  return <dl className="workstation-facts">
    {print && <>
      <div><dt>Supplier</dt><dd>{terms.supplierName}</dd></div>
      <div><dt>Device and part</dt><dd>{terms.manufacturer} · {terms.model} · <span translate="no">{terms.partNumber}</span></dd></div>
      <div><dt>Category and condition</dt><dd>{terms.category} · {terms.condition}</dd></div>
    </>}
    <div><dt>Requested quantity</dt><dd>{terms.requestedQuantity}</dd></div>
    <div><dt>Offered quantity</dt><dd>{terms.offeredQuantity}</dd></div>
    <div><dt>Unit price</dt><dd>{formatMoney(terms.unitMinor, terms.currency)}</dd></div>
    <div><dt>Delivery cost</dt><dd>{formatMoney(terms.deliveryMinor, terms.currency)}</dd></div>
    <div><dt>Quoted total</dt><dd>{formatMoney(terms.totalMinor, terms.currency)}</dd></div>
    <div><dt>Fulfillment</dt><dd>{fulfillmentLabel(terms.fulfillment)}</dd></div>
    <div><dt>Supplier-reported availability</dt><dd>{availability(terms.reportedAvailability)}</dd></div>
    <div><dt>Original validity deadline</dt><dd><time dateTime={terms.validUntil}>{time(terms.validUntil)}</time></dd></div>
  </dl>;
}

function RequestDetail({ request, actor }: { request: CommercialRequest; actor: string }) {
  const terms = currentQuote(request);
  const accepted = request.state === "accepted";
  const current = request.state === "quoted";
  const open = ["requested", "under-review", "quoted", "revision-requested"].includes(request.state);
  const printable = terms && (current || accepted);
  const form = (action: QuoteAction, submit: string, confirmation: string) => ({
    actor, requestId: request.id, operationId: randomUUID(), version: request.version, action, submit, confirmation,
  });
  return <>
    <Panel title={request.partNumber} icon={ClipboardList} description={request.manufacturer + " · " + request.model}>
      <p role="status"><strong>{commercialStates[request.state]}</strong> · {request.supplierName}</p>
      <p>Requested {request.quantity} · {request.currency} · {fulfillmentLabel(request.fulfillment)}
        {request.requiredBy && " · Required by " + request.requiredBy}</p>
      <p>{request.requirements}</p>
      <p className="hint">This request concerns the listed part. Supplier statements do not establish compatibility. Accepted terms do not reserve stock or process payment.</p>
      {request.buyer && request.state === "draft" &&
        <CommercialQuoteForm key={request.version + "-send"} {...form("send", "Send to selected supplier",
          "I consent to share these request details with this supplier.")} />}
      {!request.buyer && request.state === "requested" &&
        <CommercialQuoteForm key={request.version + "-review"} {...form("review", "Mark under review", "I am reviewing this request.")} />}
      {request.buyer && (open || request.state === "draft" || request.state === "expired") &&
        <details className="disclosure"><summary>Withdraw request</summary>
          <CommercialQuoteForm key={request.version + "-withdraw"} {...form("withdraw", "Withdraw request", "I confirm withdrawal of this request.")} />
        </details>}
    </Panel>
    {terms && <Panel title={accepted ? "Accepted commercial terms" : current ? "Current supplier quotation" : "Last submitted quotation"} icon={FileText}>
      <p>Quotation revision {terms.quoteVersion}</p>
      <QuoteFacts terms={terms} />
      <p>{terms.deliveryTerms}</p>
      {printable && <>
        <QuotationPrintDocument title={accepted ? "PartLink AI accepted marketplace quotation" : "PartLink AI marketplace quotation"}>
          <p>Quotation revision {terms.quoteVersion}</p>
          <QuoteFacts terms={terms} print />
          <p>Supplier-reported availability. This quotation does not reserve stock or process payment.</p>
        </QuotationPrintDocument>
        <PrintQuotationButton label="Print or save quotation as PDF" />
      </>}
      {accepted && request.buyer && <p><Link href={quotationPath + "?request=" + request.id + "&estimate=1"} prefetch={false}>
        Open accepted costs in RepairIQ
      </Link></p>}
      {current && request.buyer && (canAcceptCommercialQuote(request, terms) ?
        <CommercialQuoteForm key={request.version + "-accept"} {...form("accept", "Accept this quotation", "I agree to this revision and the quoted total.")} /> :
        <p className="hint">Accepting requires the requested quantity and an in-stock or backorder quotation. Request a revision if the terms need to change.</p>)}
      {current && request.buyer && <details className="disclosure"><summary>Request a revision or make a counteroffer</summary>
        <CommercialQuoteForm key={request.version + "-counter"} {...form("counter", "Send revision request", "I confirm these proposed changes.")}>
          <div className="fields two">
            <label>Proposed unit price ({request.currency})<input name="unitPrice" inputMode="decimal" maxLength={18} /></label>
            <label>Proposed delivery cost ({request.currency})<input name="deliveryCost" inputMode="decimal" maxLength={18} /></label>
            <FulfillmentSelect optional />
          </div>
          <label>Requested changes<textarea name="note" maxLength={600} rows={2} /></label>
        </CommercialQuoteForm>
      </details>}
    </Panel>}
    {!request.buyer && open && <Panel title="Respond to the buyer" icon={FileText}>
      <CommercialQuoteForm key={request.version + "-quote"} {...form("quote", current ? "Submit revised quotation" : "Submit quotation",
        "I approve sharing these terms and supplier-reported availability.")}>
        <div className="fields two">
          <label>Offered quantity<input name="quantity" type="number" min={1} max={999} required defaultValue={terms?.offeredQuantity ?? request.quantity} /></label>
          <label>Unit price ({request.currency})<input name="unitPrice" inputMode="decimal" maxLength={18} required
            defaultValue={terms ? currencyAmount(terms.unitMinor, request.currency) : undefined} /></label>
          <label>Delivery cost ({request.currency})<input name="deliveryCost" inputMode="decimal" maxLength={18}
            defaultValue={terms ? currencyAmount(terms.deliveryMinor, request.currency) : "0"} /></label>
          <FulfillmentSelect initial={terms?.fulfillment ?? request.fulfillment} />
          <label>Reported availability<select name="availability" defaultValue={terms?.reportedAvailability ?? "unknown"}>
            <option value="unknown">Unknown</option><option value="in-stock">In stock</option>
            <option value="backorder">Backorder</option><option value="out-of-stock">Out of stock</option>
          </select></label>
          <label>Valid for (days)<input name="validDays" type="number" min={1} max={30} defaultValue={7} required /></label>
        </div>
        <label>Delivery or collection terms<textarea name="note" rows={2} maxLength={600} required defaultValue={terms?.deliveryTerms} /></label>
      </CommercialQuoteForm>
      {(current || request.state === "revision-requested") && <details className="disclosure"><summary>Withdraw your quotation</summary>
        <CommercialQuoteForm key={request.version + "-withdraw-quote"} {...form("withdraw-quote", "Withdraw quotation", "I confirm this quotation is withdrawn.")} />
      </details>}
      <details className="disclosure"><summary>Decline request</summary>
        <CommercialQuoteForm key={request.version + "-decline"} {...form("decline", "Decline request", "I confirm this request will be closed.")}>
          <label>Reason for declining<textarea name="note" rows={2} maxLength={600} required /></label>
        </CommercialQuoteForm>
      </details>
    </Panel>}
    <Panel title="Quotation activity and revisions" icon={ClipboardList}>
      <ul className="commercial-history">{request.events?.map(event => <li key={event.version}>
        <div><strong>{quoteActivity[event.action]}</strong> · {event.side === "buyer" ? "Buyer" : "Supplier"} · <time dateTime={event.at}>{time(event.at)}</time></div>
        {event.note && <p>{event.note}</p>}
        {event.proposal && <p>
          {event.proposal.unitMinor !== undefined && "Proposed unit price " + formatMoney(event.proposal.unitMinor, event.proposal.currency) + ". "}
          {event.proposal.deliveryMinor !== undefined && "Proposed delivery cost " + formatMoney(event.proposal.deliveryMinor, event.proposal.currency) + ". "}
          {event.proposal.fulfillment && fulfillmentLabel(event.proposal.fulfillment)}
        </p>}
        {event.terms && <details className="disclosure"><summary>View revision {event.terms.quoteVersion} terms</summary>
          <QuoteFacts terms={event.terms} /><p>{event.terms.deliveryTerms}</p>
        </details>}
      </li>)}</ul>
    </Panel>
  </>;
}
