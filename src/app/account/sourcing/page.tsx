import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList, Package, Radar } from "lucide-react";
import { assistantTrainingFixturesEnabled } from "../../../assistant/training";
import { accountProfile, requireAccount } from "../../../auth/server";
import { getMarketplaceOffer } from "../../../database/marketplace";
import { getPrivatePart } from "../../../database/private-catalogue";
import { readInvitations, readReplies, readRequest, readRequests, readReviewedContext, readSupplierCatalogue } from "../../../database/reverse-sourcing";
import { Panel } from "../../../components/ui";
import { SourcingForm } from "../../../components/sourcing-form";
import { SourcingEstimate } from "../../../components/sourcing-estimate";
import { SourcingPartChoice } from "../../../components/sourcing-part-choice";
import { PersonalizedOffers } from "../../../components/personalized-offers";
import { uuid } from "../../../sync/contracts";
import { catalogue } from "../../../workflow/demo-catalogue";
import { evidenceForImport } from "../../../catalogue/import-evidence";
import type { ConfigurationField } from "../../../catalogue/types";
import type { PrivatePartSummary } from "../../../catalogue/import-contract";
import { formatMoney, isCurrency } from "../../../workflow/quotation";
import { verdictLabels } from "../../../workflow/repair";
import {
  assessSourcingPart, currencyAmount, offerFieldsFor, offerRankingContext, quoteFromReply, rankSourcingOffers, shareableSpecifications, suggestSupplierParts,
} from "../../../workflow/reverse-sourcing";
import type { ComponentRequest, SupplierReply } from "../../../workflow/reverse-sourcing";
import "./sourcing.css";

export const metadata = { title: "PartRadar requests | PartLink AI", robots: { index: false, follow: false } };
const requestStatus: Record<string, string> = { draft: "Private draft", open: "Open for offers", closed: "Offer selected", cancelled: "Withdrawn" };
const availability: Record<string, string> = { "in-stock": "Supplier reports in stock", backorder: "Backorder", unknown: "Availability unknown", "out-of-stock": "Out of stock" };
const condition: Record<string, string> = { new: "New", refurbished: "Refurbished", used: "Used", unspecified: "Condition unspecified" };
type Search = Record<string, string | string[] | undefined>;
type Seed = { currency?: string; manufacturer?: string; model?: string; partNumber?: string; component?: string; training?: boolean; specifications?: string };
type Reviewed = Awaited<ReturnType<typeof readReviewedContext>>;

export default async function SourcingPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { auth, user } = await requireAccount();
  const profile = await accountProfile(auth.client, user);
  if (!profile) return <p role="alert">The account workspace could not be loaded.</p>;
  const technician = profile.roles.includes("technician");
  const supplier = profile.roles.includes("supplier") && Boolean(profile.supplierProfile);
  if (!technician && !supplier) return <Panel title="PartRadar requests" icon={Radar}>
    <p>Supplier collaboration is available to authorized technician and supplier accounts.</p>
    <Link href="/account/workspace" prefetch={false}>Return to your workspace</Link>
  </Panel>;
  const params = await searchParams;
  const fixture = assistantTrainingFixturesEnabled();
  if (params.request !== undefined && !uuid(params.request)) notFound();
  const draftSeed = technician && params.new === "1";
  const marketplaceDraft = draftSeed && typeof params.listing === "string";
  const [requests, selected, privateRecord, listing] = await Promise.all([
    readRequests(auth.client), params.request ? readRequest(auth.client, params.request) : null,
    draftSeed && !marketplaceDraft && uuid(params.record) ? getPrivatePart(auth.client, user.id, params.record) : null,
    marketplaceDraft && uuid(params.listing) ? getMarketplaceOffer(params.listing).catch(() => null) : null,
  ]).catch(() => [null, null, null, null] as const);
  if (!requests) return <p role="alert">PartRadar is unavailable. Refresh the page to check again.</p>;
  if (params.request && !selected) notFound();
  const owner = technician && selected?.owner_id === user.id;
  const inbox = supplier && selected && selected.owner_id !== user.id;
  if (selected && !owner && !inbox) notFound();
  const query = typeof params.q === "string" ? params.q.slice(0, 160) : "";
  const listingComponent = listing?.category.toLowerCase();
  const validListing = listing && (listingComponent === "keyboard" || listingComponent === "touchpad");
  const seed = validListing ? { manufacturer: listing.manufacturer, model: listing.model,
    partNumber: listing.part_number.length <= 120 ? listing.part_number : "", component: listingComponent, currency: listing.currency }
    : privateRecord ? privateSeed(privateRecord, params,
    await readReviewedContext(auth.supabaseOrigin, { training: privateRecord.rights === "synthetic" })) : fixture ? demoSeed(params) : {};
  const [offers, invitations, reviewed, privateParts] = selected ? await Promise.all([
    readReplies(auth.client, selected.id), owner ? readInvitations(auth.client, selected.id) : [], readReviewedContext(auth.supabaseOrigin, selected),
    inbox && selected.status === "open" ? readSupplierCatalogue(auth.client, user.id) : [],
  ]) : [[], [], undefined, []] as const;

  return <div className="stack sourcing-hub">
    <header className="sourcing-heading">
      <div><h1>PartRadar requests</h1><p>{owner || technician ? "Send a component request and compare supplier replies." : "Review requests that technicians have shared with you."}</p></div>
      {technician && <Link className="button primary" href="/account/sourcing?new=1" prefetch={false}>New component request</Link>}
    </header>
    {supplier && <details className="disclosure"><summary>Your supplier invitation code</summary>
      <p>Share this code directly with a technician you agree to receive requests from.</p><code translate="no">{user.id}</code>
      <p><Link href="/account/catalogue" prefetch={false}>Manage your private catalogue</Link></p>
      <p><Link href="/account/supplier" prefetch={false}>Manage supplier business profile</Link></p>
    </details>}
    {marketplaceDraft && !validListing && <p role="alert">This published offer is unavailable or outside the supported sourcing categories.</p>}
    {marketplaceDraft && validListing && <p>Review these published identifiers before saving. The marketplace listing supplies no compatibility evidence, reservation or supplier invitation.</p>}
    {draftSeed && (!marketplaceDraft || validListing) && <NewRequest actor={user.id} seed={seed} fixture={fixture} />}
    {!selected && !draftSeed && <Panel icon={ClipboardList} title={supplier && !technician ? "Your inbox" : "Your requests"}>
      {requests.length ? <ul className="item-list">{requests.map(request => <li key={request.id}>
        <span><strong>{request.device_model}</strong><small>{request.part_number || request.component} · {requestStatus[request.status]}{request.training ? " · Synthetic" : ""}</small></span>
        <Link href={requestHref(request.id)} prefetch={false}>Open request</Link>
      </li>)}</ul> : <p>{supplier && !technician ? "No technician has shared a request with this account yet." : "Create a private draft or start from a PartGraph check."}</p>}
    </Panel>}
    {selected && <>
      <Link href="/account/sourcing" prefetch={false}>All requests</Link>
      <RequestSummary request={selected} reviewed={reviewed} />
      {owner && <>
        <Invitations request={selected} actor={user.id} invitations={invitations} />
        <OfferComparison request={selected} actor={user.id} offers={offers} reviewed={reviewed} quote={params.quote === "1"} />
      </>}
      {inbox && <SupplierResponse request={selected} actor={user.id} existing={offers[0]}
        suggestions={suggestSupplierParts(selected, [...privateParts], query, reviewed)} query={query} />}
    </>}
  </div>;
}

function requestHref(id: string) { return "/account/sourcing?request=" + encodeURIComponent(id); }

function specificationSeed(fields: readonly ConfigurationField[], params: Search) {
  return fields.flatMap(field => {
    const value = params["observation-" + field.id];
    return typeof value === "string" && field.values.includes(value) ? [field.id + "=" + value] : [];
  }).join("\n");
}

function privateSeed(record: PrivatePartSummary, params: Search, reviewed: Reviewed): Seed {
  const evidence = reviewed && evidenceForImport(record, reviewed.catalogue);
  const selected = evidence?.catalogue.parts.find(part => part.id === params.candidate);
  return { manufacturer: record.manufacturer, model: record.model, partNumber: selected?.partNumber ?? record.partNumber,
    component: record.category.startsWith("touchpad") ? "touchpad" : "keyboard", training: record.rights === "synthetic",
    specifications: specificationSeed(evidence?.fields ?? [], params) };
}

function demoSeed(params: Search): Seed {
  const model = catalogue.models.find(item => item.id === params.demoModel);
  const family = catalogue.families.find(item => item.id === model?.familyId);
  const maker = catalogue.manufacturers.find(item => item.id === family?.manufacturerId);
  if (!model || !maker) return {};
  const part = catalogue.parts.find(item => item.id === params.demoPart && item.manufacturerId === maker.id);
  const component = catalogue.components.find(item => item.id === (part?.componentId ?? params.component));
  return { manufacturer: maker.name, model: model.name, partNumber: part?.partNumber ?? "", component: component?.category ?? "keyboard",
    training: true, specifications: specificationSeed(model.fields, params) };
}

function NewRequest({ actor, seed, fixture }: { actor: string; seed: Seed; fixture: boolean }) {
  return <Panel title="Create a private request" icon={ClipboardList} description="Review the details before inviting a supplier. Keep contact details and device serial numbers out of the request.">
    <SourcingForm actor={actor} requestId={randomUUID()} operation="create" primary submit="Save private request"
      confirmation="I confirm the requested component and the details I entered.">
      <div className="fields two">
        <label>Manufacturer<input name="manufacturer" required maxLength={160} defaultValue={seed.manufacturer} /></label>
        <label>Device model<input name="model" required maxLength={160} defaultValue={seed.model} /></label>
        <label>Part number (optional)<input name="partNumber" maxLength={120} defaultValue={seed.partNumber} /></label>
        <label>Component<select name="component" defaultValue={seed.component}><option value="keyboard">Keyboard</option><option value="touchpad">Touchpad</option></select></label>
        <label>Quantity<input name="quantity" type="number" min={1} max={999} defaultValue={1} required /></label>
        <label>Delivery area (optional)<input name="location" maxLength={120} placeholder="e.g. Kampala" /></label>
        <label>Currency<select name="currency" defaultValue={seed.currency ?? "UGX"}><option>UGX</option><option>USD</option><option>KES</option></select></label>
        <label>Maximum budget including delivery (optional)<input name="budget" maxLength={18} inputMode="decimal" /></label>
      </div>
      <label>What should the supplier provide?<textarea name="scope" rows={2} maxLength={1200} required
        placeholder="e.g. Confirm the printed part number and return terms." /></label>
      <details className="disclosure" open={Boolean(seed.specifications) || undefined}>
        <summary>Required specifications</summary>
        <label>Observed specifications<textarea name="specifications" rows={3} maxLength={2200} defaultValue={seed.specifications}
          placeholder={"connector=wide\nlayout=us"} /></label>
        <p className="hint">Use one name=value per line. PartGraph checks recognized attributes against independently reviewed evidence.</p>
      </details>
      {fixture && (seed.training ? <input type="hidden" name="training" value="yes" /> :
        <label className="check"><input name="training" type="checkbox" value="yes" />Use synthetic training data</label>)}
      {seed.training && <p className="simulation-note">Synthetic demonstration request.</p>}
    </SourcingForm>
  </Panel>;
}

function Evidence({ fit }: { fit: ReturnType<typeof assessSourcingPart> }) {
  if (!fit?.decision.evidence.length) return null;
  return <details className="disclosure"><summary>Reviewed compatibility evidence</summary>
    <p>{fit.decision.explanation}</p>
    <ul>{fit.decision.evidence.flatMap(item => item.citations.map(citation => <li key={item.assertionId + citation.locator}>
      <a href={/^https:\/\//i.test(citation.source.url) ? citation.source.url : undefined} rel="noreferrer" target="_blank">{citation.source.title} · {citation.locator}</a>
      {" · reviewed " + item.verifiedOn}</li>))}</ul>
  </details>;
}

function RequestSummary({ request, reviewed }: { request: ComponentRequest; reviewed: Reviewed }) {
  const fit = request.manufacturer && request.part_number ? assessSourcingPart(request,
    { manufacturer: request.manufacturer, partNumber: request.part_number }, reviewed) : null;
  const specs = Object.entries(shareableSpecifications(request.specifications));
  return <Panel title={request.device_model} icon={Package} className="sourcing-request">
    <div className="actions"><span className="sourcing-tag">{requestStatus[request.status]}</span>
      {request.training && <span className="sourcing-tag training">Synthetic demonstration</span>}</div>
    <p><strong>{request.part_number || request.component}</strong> · {request.manufacturer} · Quantity {request.quantity}</p>
    <p>{request.scope}</p>
    <p className="hint">{request.fulfillment_area ? "Delivery area " + request.fulfillment_area : "Delivery area to agree"}
      {request.budget_minor !== null && isCurrency(request.quote_currency) && " · Budget " + formatMoney(request.budget_minor, request.quote_currency)}</p>
    {specs.length > 0 && <details className="disclosure"><summary>Required specifications</summary>
      <dl className="catalogue-original">{specs.map(([field, value]) => <div key={field}><dt>{field.replaceAll("-", " ")}</dt><dd>{value}</dd></div>)}</dl>
    </details>}
    <Evidence fit={fit} />
  </Panel>;
}

function Invitations({ request, actor, invitations }: { request: ComponentRequest; actor: string; invitations: readonly { supplier_id: string }[] }) {
  const open = request.status === "open" || request.status === "draft";
  return <Panel title="Supplier invitations" icon={Radar} description="Only invited, authorized suppliers can read the request.">
    {open && <SourcingForm actor={actor} requestId={request.id} operation="invite" primary submit="Share with supplier"
      confirmation="Share this request, including its requirements and evidence, with this supplier.">
      <label>Supplier invitation code<input name="supplierId" required maxLength={36} placeholder="Paste the code from your supplier" /></label>
    </SourcingForm>}
    {invitations.length > 0 && <details className="disclosure"><summary>Manage invitations ({invitations.length})</summary>
      <ul className="item-list">{invitations.map(({ supplier_id }) => <li key={supplier_id}>
        <span>Code ending {supplier_id.slice(-6)}</span>
        <SourcingForm actor={actor} requestId={request.id} operation="revoke" submit="Revoke access" confirmation="Remove this supplier’s access.">
          <input type="hidden" name="supplierId" value={supplier_id} />
        </SourcingForm>
      </li>)}</ul>
    </details>}
    {open && <details className="disclosure"><summary>Withdraw this request</summary>
      <SourcingForm actor={actor} requestId={request.id} operation="cancel" submit="Withdraw request" confirmation="Close this request to new offers." />
    </details>}
  </Panel>;
}

function OfferComparison({ request, actor, offers, reviewed, quote }: { request: ComponentRequest; actor: string; offers: readonly SupplierReply[]; reviewed: Reviewed; quote: boolean }) {
  const ranked = rankSourcingOffers(request, offers, reviewed);
  const accepted = ranked.find(row => row.canQuote);
  const currency = isCurrency(request.quote_currency) ? request.quote_currency : "UGX";
  return <>
    <Panel title="Compare supplier offers" icon={Package}
      description="Documented fit and specification coverage lead the ranking, followed by availability, budget, landed cost, condition, and delivery. Supplier claims still need review.">
      {!ranked.length && <p>No supplier offers yet.</p>}
      <PersonalizedOffers owner={actor} rows={ranked.map(row => ({ id: row.offer.id, ...offerRankingContext(row) }))}
        cards={ranked.map(({ offer, fit, checks, total, canChoose, expired, withinBudget }) => <article className="sourcing-offer stack" key={offer.id}>
        <header><h3>{offer.supplier_label}</h3><p>{offer.offered_part} · {offer.offered_manufacturer}</p></header>
        <p><strong>{formatMoney(total, currency)}</strong> landed for {request.quantity} · {condition[offer.condition]}</p>
        <p>{availability[offer.availability]} · {offer.quantity} offered · {offer.delivery_days === null ? "Delivery estimate pending" : offer.delivery_days + " days to deliver"}</p>
        <p><strong>{fit ? verdictLabels[fit.decision.verdict] : "Fit evidence unavailable"}</strong>{!withinBudget && " · Above budget"}
          {offer.quantity < request.quantity && " · Quantity below the request"}</p>
        {offer.expires_at && offer.response === "pending" && <p className="hint">
          {expired ? "Offer expired" : "Offer valid until " + offer.expires_at.slice(0, 10) + " UTC"}</p>}
        {(checks.confirmed > 0 || checks.missing.length > 0) && <p className="hint">{checks.confirmed} required specifications addressed{checks.missing.length ? ". Verify " + checks.missing.join(", ") : "."}</p>}
        {checks.conflicts.length > 0 && <p className="fit-caution">Supplier details differ for {checks.conflicts.join(", ")}.</p>}
        {offer.evidence_note && <p className="hint">Supplier’s evidence note · {offer.evidence_note}</p>}
        <Evidence fit={fit} />
        {(offer.response !== "pending" || offer.status === "withdrawn") && <p className="sourcing-tag">{offer.status === "withdrawn" ? "Withdrawn" : offer.response === "accepted" ? "Selected" : "Declined"}</p>}
        {request.status === "open" && offer.response === "pending" && offer.status === "active" && <div className="stack">
          {canChoose && <SourcingForm actor={actor} requestId={request.id} operation="accept" primary submit="Accept offer"
            confirmation="Select these terms and close the request."><OfferIdentity offer={offer} /></SourcingForm>}
          <details className="disclosure"><summary>Decline this offer</summary>
            <SourcingForm actor={actor} requestId={request.id} operation="reject" submit="Decline offer" confirmation="Record this offer as declined.">
              <OfferIdentity offer={offer} />
            </SourcingForm>
          </details>
        </div>}
      </article>)} />
      {accepted && <Link href={requestHref(request.id) + "&quote=1#repairiq"} className="button primary" prefetch={false}>Open selected offer in RepairIQ</Link>}
    </Panel>
    {quote && accepted && <section id="repairiq" className="stack" aria-label="RepairIQ estimate">
      <h2>RepairIQ estimate</h2><p>{request.training ? "Synthetic offer" : "Selected supplier reply"} · {accepted.offer.offered_part} · {accepted.offer.supplier_label}</p>
      {accepted.fit?.decision.verdict !== "documented-compatible" && <p className="hint">Provisional estimate. Confirm compatibility before ordering.</p>}
      <SourcingEstimate key={accepted.offer.id} initial={quoteFromReply(request, accepted.offer)} identity={{
        device: request.device_model,
        partNumber: accepted.offer.offered_part,
        status: request.training ? "synthetic" : accepted.fit?.decision.verdict === "documented-compatible" ? undefined : "provisional",
      }} />
    </section>}
  </>;
}

function OfferIdentity({ offer }: { offer: SupplierReply }) {
  return <><input type="hidden" name="offerId" value={offer.id} /><input type="hidden" name="version" value={offer.updated_at} /></>;
}

function SupplierResponse({ request, actor, existing, suggestions, query }: { request: ComponentRequest; actor: string;
  existing: SupplierReply | undefined; suggestions: ReturnType<typeof suggestSupplierParts>; query: string }) {
  const canEdit = request.status === "open" && (!existing || existing.response === "pending");
  const currency = isCurrency(request.quote_currency) ? request.quote_currency : "UGX";
  return <Panel title="Your response" icon={Package}>
    {existing && <p><strong>{existing.offered_part}</strong> · {formatMoney(existing.unit_price_minor, currency)} per unit · {
      existing.status === "withdrawn" ? "Withdrawn" : existing.response === "accepted" ? "Selected by technician" : existing.response === "rejected" ? "Declined" : "Submitted"
    }</p>}
    {!canEdit && <p className="hint">This request is no longer accepting a reply from your account.</p>}
    {canEdit && <>
      <form method="get" action="/account/sourcing" className="actions sourcing-search">
        <input type="hidden" name="request" value={request.id} />
        <label>Search your private catalogue<input name="q" defaultValue={query} maxLength={160} placeholder="Part number or device model" /></label>
        <button className="button secondary">Search catalogue</button>
      </form>
      {suggestions.length === 0 ? <p>No matching records. Try a part number or <Link href="/account/catalogue" prefetch={false}>review a catalogue import</Link>.</p> :
        <SourcingForm actor={actor} requestId={request.id} operation="submit" primary submit={existing ? "Update offer" : "Send offer"}
          confirmation="I have permission to share the selected identity, checked specifications, and terms with this technician.">
          <input type="hidden" name="version" value={existing?.updated_at ?? ""} />
          <SourcingPartChoice key={existing?.updated_at ?? "new"} initial={suggestions.find(row => row.part.partNumber === existing?.offered_part)?.part.id ?? ""}
            choices={suggestions.map(({ part, fit }) => ({ id: part.id, fields: offerFieldsFor(request, part),
              label: part.partNumber + " · " + (fit ? verdictLabels[fit.decision.verdict] : "Verify fit") }))} />
          <details className="disclosure"><summary>Why these parts were suggested</summary>
            <ul className="item-list">{suggestions.map(({ part, fit, checks }) => <li key={part.id}><span><strong>{part.partNumber}</strong>
              <small>{fit ? verdictLabels[fit.decision.verdict] : "No independent fit evidence"} · {checks.confirmed} required specifications addressed</small></span></li>)}</ul>
          </details>
          <div className="fields two">
            <label>Price per part ({currency})<input name="unitCost" inputMode="decimal" required maxLength={18} defaultValue={existing && currencyAmount(existing.unit_price_minor, currency)} /></label>
            <label>Delivery cost ({currency})<input name="transport" inputMode="decimal" required maxLength={18} defaultValue={existing ? currencyAmount(existing.transport_minor, currency) : "0"} /></label>
            <label>Quantity available<input name="quantity" type="number" min={1} max={999} required defaultValue={existing?.quantity ?? request.quantity} /></label>
            <label>Availability<select name="availability" defaultValue={existing?.availability ?? "unknown"}>{Object.entries(availability).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
            <label>Condition<select name="condition" defaultValue={existing?.condition ?? "unspecified"}>{Object.entries(condition).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
            <label>Estimated delivery days<input name="deliveryDays" type="number" min={0} max={365} defaultValue={existing?.delivery_days ?? ""} /></label>
            <label>Offer valid for how many days?<input name="validDays" type="number" min={1} max={30} defaultValue={7} required /></label>
          </div>
          <label>Supporting evidence (optional)<textarea name="evidenceNote" maxLength={400} rows={2} defaultValue={existing?.evidence_note ?? ""}
            placeholder="e.g. Matched the part number on the label and measured the connector." /></label>
        </SourcingForm>}
      {existing?.status === "active" && <details className="disclosure"><summary>Withdraw your offer</summary>
        <SourcingForm actor={actor} requestId={request.id} operation="withdraw-offer" submit="Withdraw offer" confirmation="Remove this offer from consideration.">
          <input type="hidden" name="version" value={existing.updated_at} />
        </SourcingForm>
      </details>}
    </>}
  </Panel>;
}
