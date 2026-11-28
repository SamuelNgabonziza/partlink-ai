"use client";

import { useRef, useState } from "react";
import { Box, Copy, ExternalLink, MessageSquare, Plus, Radar, Scale } from "lucide-react";
import { buildEnquiry, catalogue, describeModel, shareableEnquiry } from "../workflow/repair.ts";
import type { RepairDraft } from "../workflow/repair.ts";
import { formatMoney, landedCost, parseQuantity } from "../workflow/quotation.ts";
import type { Offer } from "../workflow/quotation.ts";
import { Feedback, Empty, Panel, errorMessage } from "./ui";

const blankOffer = { supplier: "", unitCost: "", transport: "0", note: "", simulated: true };

export function Sourcing({ draft, change, onNext }: {
  draft: RepairDraft; change: (patch: Partial<RepairDraft>) => void; onNext: () => void;
}) {
  const [offer, setOffer] = useState(blankOffer);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const enquiry = useRef<HTMLTextAreaElement>(null);
  const part = catalogue.parts.find(item => item.id === draft.partId);
  const component = catalogue.components.find(item => item.id === draft.componentId);

  async function copyEnquiry() {
    setError("");
    setStatus("");
    try {
      const text = shareableEnquiry(draft.enquiry);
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
      if (draft.offers.length >= 20) throw new Error("Remove an offer before adding more.");
      if (!offer.supplier.trim()) throw new Error("Enter a supplier label.");
      landedCost(offer.unitCost, offer.transport, parseQuantity(draft.quantity), draft.currency);
      const next: Offer = { ...offer, supplier: offer.supplier.trim(), id: crypto.randomUUID(), currency: draft.currency };
      change({ offers: [...draft.offers, next] });
      setOffer(blankOffer);
      setStatus("Supplier response added to the draft.");
    } catch (issue) { setError(errorMessage(issue)); }
  }
  return <>
    <div className="context-strip">
      <div><Box size={22} aria-hidden /><span><small>Requested component</small><strong>{component?.name ?? "Unlisted component"}</strong>
        <small>{describeModel(draft.modelId)}{part && <> · Candidate <span translate="no">{part.partNumber}</span></>}</small></span></div>
      <div><Radar size={22} aria-hidden /><span><small>PartRadar</small><strong>Manual supplier enquiries</strong></span></div>
    </div>
    <div className="grid two">
      <Panel title="Draft an enquiry" icon={Radar} description={"Device: " + describeModel(draft.modelId)}>
        <form className="stack" onSubmit={event => {
          event.preventDefault(); setError(""); setStatus("");
          try { change({ enquiry: buildEnquiry(draft) }); setStatus("Enquiry generated. Review it before sharing."); }
          catch (issue) { setError(errorMessage(issue)); }
        }}>
          <div className="fields two">
            <label>Quantity<input required inputMode="numeric" maxLength={3} value={draft.quantity}
              onChange={event => change({ quantity: event.target.value, enquiry: "" })} /></label>
            <label>Preferred area<input placeholder="e.g. Kampala" maxLength={100} value={draft.location}
              onChange={event => change({ location: event.target.value, enquiry: "" })} /></label>
          </div>
          <label>Additional requirements<textarea maxLength={600} rows={2} value={draft.requirements}
            placeholder="e.g. Please include return terms"
            onChange={event => change({ requirements: event.target.value, enquiry: "" })} /></label>
          <button className="button primary">Generate enquiry</button>
        </form>
        <div className="stack divider">
          <label htmlFor="editable-enquiry">Editable enquiry</label>
          <textarea id="editable-enquiry" ref={enquiry} rows={8} maxLength={2800} value={draft.enquiry}
            onChange={event => change({ enquiry: event.target.value })} />
          <div className="actions">
            <button className="button secondary" onClick={() => void copyEnquiry()} disabled={!draft.enquiry.trim()}><Copy size={16} aria-hidden />Copy enquiry</button>
            <button className="button whatsapp" disabled={!draft.enquiry.trim()} onClick={() => {
              window.open("https://wa.me/?text=" + encodeURIComponent(shareableEnquiry(draft.enquiry)), "_blank", "noopener,noreferrer");
            }}><ExternalLink size={16} aria-hidden />Open WhatsApp</button>
          </div>
          <p className="hint">The training label stays on shared text. You choose the recipient and send it in WhatsApp.</p>
        </div>
      </Panel>
      <Panel title="Record a supplier response" icon={MessageSquare} description={"Amounts in " + draft.currency + ". Enter actual replies or keep the simulated label selected."}>
        <form className="stack" onSubmit={event => { event.preventDefault(); appendOffer(); }}>
          <label>Supplier label<input required value={offer.supplier} maxLength={80}
            onChange={event => setOffer({ ...offer, supplier: event.target.value })} /></label>
          <div className="fields two">
            <label>Price per part<input required inputMode="decimal" maxLength={18} value={offer.unitCost}
              onChange={event => setOffer({ ...offer, unitCost: event.target.value })} /></label>
            <label>Transport for order<input required inputMode="decimal" maxLength={18} value={offer.transport}
              onChange={event => setOffer({ ...offer, transport: event.target.value })} /></label>
          </div>
          <label>Condition, terms or expiry<textarea rows={2} maxLength={250} value={offer.note}
            onChange={event => setOffer({ ...offer, note: event.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={offer.simulated}
            onChange={event => setOffer({ ...offer, simulated: event.target.checked })} />Simulated offer</label>
          <button className="button secondary"><Plus size={16} aria-hidden />Add supplier response</button>
        </form>
        {!draft.offers.length && <div className="divider"><Empty>No supplier responses recorded.</Empty></div>}
        <button className="button primary" onClick={onNext}>Continue to quotation</button>
      </Panel>
    </div>
    {draft.offers.length > 0 && <Panel title="Supplier offer comparison" icon={Scale} description="Landed cost uses the current quantity and the transport you entered.">
      <table className="data-table">
        <caption className="sr-only">Recorded supplier prices</caption>
        <thead><tr><th scope="col">Supplier</th><th scope="col">Unit price</th><th scope="col">Landed cost</th></tr></thead>
        <tbody>{draft.offers.map(item => <tr key={item.id}><td><strong>{item.supplier}</strong>
          <small>{item.simulated ? "Simulated" : "User-entered · unverified"}</small>{item.note && <small>{item.note}</small>}
          <button className="button quiet" aria-label={"Remove " + item.supplier} onClick={() => {
            const selected = item.id === draft.selectedOfferId;
            change({ offers: draft.offers.filter(value => value.id !== item.id),
              ...(selected ? { selectedOfferId: "", quote: { ...draft.quote, unitCost: "", transport: "0" } } : {}) });
          }}>Remove</button></td>
          <td>{formatOffer(item)}</td><td>{formatLanded(item, draft.quantity)}</td></tr>)}</tbody>
      </table>
    </Panel>}
    {error && <Feedback error>{error}</Feedback>}
    {status && <Feedback>{status}</Feedback>}
  </>;
}

function formatLanded(offer: Offer, quantity: string): string {
  try { return formatMoney(landedCost(offer.unitCost, offer.transport, parseQuantity(quantity), offer.currency), offer.currency); }
  catch { return "Check quantity"; }
}

function formatOffer(offer: Offer): string {
  try { return formatMoney(landedCost(offer.unitCost, "0", 1, offer.currency), offer.currency) + " per part"; }
  catch { return "Invalid price"; }
}
