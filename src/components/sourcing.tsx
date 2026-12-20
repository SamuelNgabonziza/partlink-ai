"use client";

import { useRef, useState } from "react";
import { Copy, ExternalLink, MessageSquare, Pencil, Plus, Radar, Scale } from "lucide-react";
import { useWorkspaceCatalogue } from "./workspace-catalogue";
import { workspaceGraph } from "../catalogue/workspace-catalogue";
import { buildEnquiry, shareableEnquiry } from "../workflow/repair.ts";
import type { RepairDraft } from "../workflow/repair.ts";
import { formatMoney, landedCost, offerAvailability, offerConditions, offerEvidence, parseQuantity, unknownOfferDetails } from "../workflow/quotation.ts";
import type { Currency, Offer, OfferDetails } from "../workflow/quotation.ts";
import { rankSupplierOffers } from "../workflow/supplier-ranking.ts";
import type { RankingPreferences } from "../workflow/part-adapt.ts";
import { Feedback, Panel, errorMessage } from "./ui";

const blankOffer = { supplier: "", unitCost: "", transport: "0", note: "", simulated: true, details: unknownOfferDetails };

export function Sourcing({ draft, change, onNext, ranking }: {
  draft: RepairDraft; change: (patch: Partial<RepairDraft>) => void; onNext: () => void; ranking?: RankingPreferences | undefined;
}) {
  const context = useWorkspaceCatalogue();
  const { catalogue } = context;
  const fixture = context.status === "fixture";
  const initialOffer = fixture ? blankOffer : { ...blankOffer, simulated: false };
  const [offer, setOffer] = useState(initialOffer);
  const [editing, setEditing] = useState("");
  const [template, setTemplate] = useState<"quote" | "delivery">("quote");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const enquiry = useRef<HTMLTextAreaElement>(null);
  const reply = useRef<HTMLDetailsElement>(null);
  const supplierName = useRef<HTMLInputElement>(null);
  const part = catalogue.parts.find(item => item.id === draft.partId);
  const comparableParts = catalogue.parts.filter(item => item.componentId === draft.componentId);
  const groups = rankSupplierOffers(draft, ranking, fixture ? undefined : workspaceGraph(context).evaluate(draft).verdict);

  function editDetails(patch: Partial<OfferDetails>) {
    setOffer(previous => ({ ...previous, details: { ...previous.details, ...patch } }));
  }

  async function copyEnquiry() {
    setError("");
    setStatus("");
    try {
      const text = shareableEnquiry(draft.enquiry, fixture);
      try {
        await navigator.clipboard.writeText(text);
        setStatus("Enquiry copied.");
      } catch {
        change({ enquiry: text });
        requestAnimationFrame(() => { enquiry.current?.focus(); enquiry.current?.select(); });
        setStatus("Use your browser’s copy command to copy the selected enquiry.");
      }
    } catch (issue) { setError(errorMessage(issue)); }
  }

  function appendOffer() {
    setError("");
    setStatus("");
    try {
      if (!editing && draft.offers.length >= 20) throw new Error("Remove an offer before adding more.");
      if (!offer.supplier.trim()) throw new Error("Enter a supplier label.");
      if (offer.details.partId && offer.details.evidence === "none") throw new Error("Select how you checked the offered identifier, or leave the identifier unconfirmed.");
      landedCost(offer.unitCost, offer.transport, parseQuantity(draft.quantity), draft.currency);
      const next: Offer = { ...offer, supplier: offer.supplier.trim(), id: editing || crypto.randomUUID(), currency: draft.currency };
      const offers = editing ? draft.offers.map(previous => previous.id === editing ? next : previous) : [...draft.offers, next];
      change({ offers, ...(editing && editing === draft.selectedOfferId ? {
        selectedOfferId: "", quote: { ...draft.quote, unitCost: "", transport: "0" },
      } : {}) });
      setOffer(initialOffer);
      setEditing("");
      setStatus(editing ? "Supplier response updated. Review the offer before using it in a quotation." : "Supplier response added to the draft.");
    } catch (issue) { setError(errorMessage(issue)); }
  }
  return <>
    {part && <p className="quote-selection">Requested part <strong translate="no">{part.partNumber}</strong></p>}
    <div className="comparison-setup">
      <label>Quantity<input required inputMode="numeric" maxLength={3} value={draft.quantity}
        onChange={event => change({ quantity: event.target.value, enquiry: "" })} /></label>
      <p className="hint">You can continue to the estimate without a supplier reply. Compare only the prices and details you enter here.</p>
    </div>
    <div className="grid comparison-tools">
      <details ref={reply} className="disclosure" open={draft.offers.length > 0 || undefined}><summary>Record a supplier reply</summary>
      <Panel title="Add an option" icon={MessageSquare} description={"Amounts in " + draft.currency + (fixture ? ". Demo offers stay marked as simulated." : ". Record a reply you received from a supplier.")}>
        <form className="stack" onSubmit={event => { event.preventDefault(); appendOffer(); }}>
          <label>Supplier label<input ref={supplierName} required value={offer.supplier} maxLength={80}
            onChange={event => setOffer({ ...offer, supplier: event.target.value })} /></label>
          <div className="fields two">
            <label>Price per part<input required inputMode="decimal" maxLength={18} value={offer.unitCost}
              onChange={event => setOffer({ ...offer, unitCost: event.target.value })} /></label>
            <label>Transport for order<input required inputMode="decimal" maxLength={18} value={offer.transport}
              onChange={event => setOffer({ ...offer, transport: event.target.value })} /></label>
          </div>
          {fixture && <label className="check"><input type="checkbox" checked={offer.simulated}
            onChange={event => setOffer({ ...offer, simulated: event.target.checked,
              details: { ...offer.details, partId: "", evidence: "none" } })} />Simulated offer</label>}
          <details className="disclosure"><summary>Part evidence, condition and availability</summary>
          <label>Condition, delivery estimate or terms<textarea rows={2} maxLength={250} value={offer.note}
            onChange={event => setOffer({ ...offer, note: event.target.value })} /></label>
          <div className="fields two">
            <label>Reported condition<select value={offer.details.condition}
              onChange={event => editDetails({ condition: event.target.value as OfferDetails["condition"] })}>
              {Object.entries(offerConditions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <label>Reported availability<select value={offer.details.availability}
              onChange={event => editDetails({ availability: event.target.value as OfferDetails["availability"] })}>
              {Object.entries(offerAvailability).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          </div>
          {offer.simulated && <div className="fields two">
            <label>Offered fixture part<select value={offer.details.partId}
              onChange={event => editDetails({ partId: event.target.value, evidence: "none" })}>
              <option value="">Identifier unconfirmed</option>
              {comparableParts.map(item => <option key={item.id} value={item.id}>{item.partNumber}</option>)}
            </select></label>
            <label>Identifier evidence<select disabled={!offer.details.partId} value={offer.details.evidence}
              onChange={event => editDetails({ evidence: event.target.value as OfferDetails["evidence"] })}>
              {Object.entries(offerEvidence).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          </div>}
          </details>
          <div className="actions">
            <button className="button secondary"><Plus size={16} aria-hidden />{editing ? "Save supplier response" : "Add supplier response"}</button>
            {editing && <button type="button" className="button quiet" onClick={() => { setEditing(""); setOffer(initialOffer); setError(""); }}>Cancel edit</button>}
          </div>
        </form>
      </Panel></details>
      <details className="disclosure"><summary>Write a message to a supplier</summary>
      <Panel title="Draft an enquiry" icon={Radar} description="Write a message you can copy or send yourself.">
        <form className="stack" onSubmit={event => {
          event.preventDefault(); setError(""); setStatus("");
          try {
            const requirements = template === "delivery"
              ? ["Please state delivery charges, the estimated delivery date and any return terms.", draft.requirements].filter(Boolean).join("\n")
              : draft.requirements;
            change({ enquiry: buildEnquiry({ ...draft, requirements }, context) });
            setStatus("Enquiry generated. Review it before sharing.");
          }
          catch (issue) { setError(errorMessage(issue)); }
        }}>
          <label>Enquiry template<select value={template} onChange={event => setTemplate(event.target.value === "delivery" ? "delivery" : "quote")}>
            <option value="quote">Price and availability</option>
            <option value="delivery">Delivery and return terms</option>
          </select></label>
            <label>Preferred area<input placeholder="e.g. Kampala" maxLength={100} value={draft.location}
              onChange={event => change({ location: event.target.value, enquiry: "" })} /></label>
          <label>Additional requirements<textarea maxLength={600} rows={2} value={draft.requirements}
            placeholder="e.g. Please include return terms"
            onChange={event => change({ requirements: event.target.value, enquiry: "" })} /></label>
          <button className="button secondary">Generate enquiry</button>
        </form>
        <div className="stack divider">
          <label htmlFor="editable-enquiry">Editable enquiry</label>
          <textarea id="editable-enquiry" ref={enquiry} rows={8} maxLength={2800} value={draft.enquiry}
            onChange={event => change({ enquiry: event.target.value })} />
          <div className="actions">
            <button className="button secondary" onClick={() => void copyEnquiry()} disabled={!draft.enquiry.trim()}><Copy size={16} aria-hidden />Copy enquiry</button>
            <button className="button whatsapp" disabled={!draft.enquiry.trim()} onClick={() => {
              try { window.open("https://wa.me/?text=" + encodeURIComponent(shareableEnquiry(draft.enquiry, fixture)), "_blank", "noopener,noreferrer"); }
              catch (issue) { setError(errorMessage(issue)); }
            }}><ExternalLink size={16} aria-hidden />Open WhatsApp</button>
          </div>
          <p className="hint">The training label stays on shared text. You choose the recipient and send it in WhatsApp.</p>
        </div>
      </Panel></details>
    </div>
    {groups.length > 0 && <Panel title="Supplier offer comparison" icon={Scale}
      description="Fit and reported availability come first, followed by identifier evidence, condition and landed cost.">
      <table className="data-table supplier-comparison">
        <caption className="sr-only">Recorded supplier prices</caption>
        <thead><tr><th scope="col">Supplier and evidence</th><th scope="col">Unit price</th><th scope="col">Landed cost</th></tr></thead>
        {groups.map(({ simulated, entries }) => <tbody key={String(simulated)}>
          <tr><th scope="rowgroup" colSpan={3}>{simulated ? "Simulated offers" : "Recorded replies · unverified"}</th></tr>
          {entries.map(({ offer: item, details, part: offeredPart, total, reason, usable, recommended, preference }) => <tr key={item.id}>
          <td><strong>{item.supplier}</strong>
            {recommended && <small><strong>Recommended training offer</strong></small>}
            <small>{offeredPart?.partNumber && offeredPart.partNumber + " · "}{reason}</small>
            <small>{offerConditions[details.condition]} · {offerAvailability[details.availability]} · {offerEvidence[details.evidence]}</small>
            {preference.reason && <small>{preference.reason}</small>}
            {item.note && <small>{item.note}</small>}
          <div className="actions">
          <button className="button secondary" disabled={!usable} onClick={() => {
            change({ selectedOfferId: item.id, quote: { ...draft.quote, unitCost: item.unitCost, transport: item.transport } });
            onNext();
          }}>Quote this offer</button>
          <button type="button" className="button quiet" aria-label={"Edit reply from " + item.supplier} onClick={() => {
            setEditing(item.id);
            setOffer({ supplier: item.supplier, unitCost: item.unitCost, transport: item.transport, note: item.note,
              simulated: item.simulated, details: item.details ?? unknownOfferDetails });
            setError(""); setStatus("");
            if (reply.current) reply.current.open = true;
            supplierName.current?.focus();
          }}><Pencil size={15} aria-hidden />Edit reply</button>
          <button className="button quiet" aria-label={"Remove " + item.supplier} onClick={() => {
            const selected = item.id === draft.selectedOfferId;
            if (editing === item.id) { setEditing(""); setOffer(initialOffer); }
            change({ offers: draft.offers.filter(value => value.id !== item.id),
              ...(selected ? { selectedOfferId: "", quote: { ...draft.quote, unitCost: "", transport: "0" } } : {}) });
          }}>Remove</button></div></td>
          <td>{unitPrice(item)}</td><td>{total === null ? "Check quantity or amount" : tablePrice(total, item.currency)}</td>
        </tr>)}</tbody>)}
      </table>
    </Panel>}
    {error && <Feedback error>{error}</Feedback>}
    {status && <Feedback>{status}</Feedback>}
    <div className="actions"><button type="button" className="button primary" onClick={() => {
      try { parseQuantity(draft.quantity); onNext(); }
      catch (issue) { setError(errorMessage(issue)); }
    }}>Continue to quotation</button></div>
  </>;
}

function unitPrice(offer: Offer) {
  try { return tablePrice(landedCost(offer.unitCost, "0", 1, offer.currency), offer.currency); }
  catch { return "Invalid price"; }
}

function tablePrice(amount: number, currency: Currency) {
  return formatMoney(amount, currency).replace(/^(\w{3})\s+/, "$1 ");
}
