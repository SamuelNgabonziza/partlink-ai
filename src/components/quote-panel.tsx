"use client";

import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Calculator, ClipboardList, Printer, Scale } from "lucide-react";
import { calculateQuote, formatMoney, parseMoney, parseQuantity } from "../workflow/quotation.ts";
import type { QuoteInput } from "../workflow/quotation.ts";
import type { RepairDraft } from "../workflow/repair.ts";
import { catalogue, describeModel, evaluateDemoFit } from "../workflow/repair.ts";
import type { RankingPreferences } from "../workflow/part-adapt.ts";
import { rankSupplierOffers } from "../workflow/supplier-ranking.ts";
import { Empty, Feedback, Panel, errorMessage } from "./ui";

const fields: { key: keyof QuoteInput; label: string }[] = [
  { key: "unitCost", label: "Component cost per unit" },
  { key: "transport", label: "Transport expenses" },
  { key: "additional", label: "Additional expenses" },
  { key: "labourCost", label: "Internal labour cost" },
  { key: "partsCharge", label: "Customer charge for parts" },
  { key: "labourCharge", label: "Customer labour charge" },
];

export type QuotationIdentity = {
  device: string;
  partNumber: string | null;
  status?: "synthetic" | "provisional" | undefined;
};

const subscribeToDocument = () => () => {};
const documentReady = () => true;
const documentUnavailable = () => false;

function PrintedQuotation({ identity, quantity, total }: { identity: QuotationIdentity; quantity: string; total: string }) {
  const ready = useSyncExternalStore(subscribeToDocument, documentReady, documentUnavailable);
  if (!ready) return null;
  // Only these customer-facing fields enter the print document.
  return createPortal(<article className="printable-quote" aria-labelledby="printed-quotation-title">
    <h1 id="printed-quotation-title">PartLink AI repair quotation</h1>
    <dl>
      <div><dt>Device</dt><dd translate="no">{identity.device}</dd></div>
      <div><dt>Part identifier</dt><dd translate="no">{identity.partNumber ?? "Unconfirmed"}</dd></div>
      <div><dt>Quantity</dt><dd>{quantity}</dd></div>
      <div><dt>Customer quotation</dt><dd>{total}</dd></div>
    </dl>
    {identity.status === "synthetic" && <p>Synthetic quotation for training only.</p>}
    {identity.status === "provisional" && <p>Provisional estimate. Confirm compatibility before ordering.</p>}
  </article>, document.body);
}

export function QuotePanel({ draft, change, onSave, canSave, result, onCalculate, saveLabel, saveStatus, account, onSettings, onHistory,
  ranking, onComplete, feedbackStatus, identity }: {
  draft: RepairDraft; change: (patch: Partial<RepairDraft>) => void; onSave?: () => void; canSave?: boolean;
  result: ReturnType<typeof calculateQuote> | null; onCalculate: (result: ReturnType<typeof calculateQuote>) => void;
  saveLabel?: string; saveStatus?: string; account?: boolean; onSettings?: () => void; onHistory?: () => void;
  ranking?: RankingPreferences | undefined; onComplete?: (() => void) | undefined; feedbackStatus?: string | undefined;
  identity?: QuotationIdentity | undefined;
}) {
  const [error, setError] = useState<{ message: string; field?: keyof QuoteInput } | null>(null);
  const [live, setLive] = useState(Boolean(result));
  const money = (amount: number) => formatMoney(amount, draft.currency);
  const selected = draft.offers.find(offer => offer.id === draft.selectedOfferId);
  const groups = rankSupplierOffers(draft, ranking);
  const scope = identity ?? {
    device: describeModel(draft.modelId),
    partNumber: catalogue.parts.find(part => part.id === draft.partId)?.partNumber ?? null,
    status: selected?.simulated || catalogue.models.some(model => model.id === draft.modelId)
      ? "synthetic" as const : "provisional" as const,
  };
  let estimate = result;
  if (live && !estimate) {
    try { estimate = calculateQuote(draft.quote, parseQuantity(draft.quantity), draft.currency); }
    catch { /* An incomplete draft can still be saved. */ }
  }
  return <>
    <div className="grid quote-workstation" data-quotation-workspace>
    <Panel title="Sourcing and quote inputs" icon={Scale} className="quote-sourcing" description="Review the selected offer or enter costs directly in the estimate.">
    <dl className="workstation-facts">
      <div><dt>Device</dt><dd>{scope.device}</dd></div>
      <div><dt>Part</dt><dd translate="no">{scope.partNumber ?? "Unconfirmed identifier"}</dd></div>
      <div><dt>Selected offer</dt><dd>{selected?.supplier ?? (identity ? "Accepted supplier offer" : "Manual estimate")}</dd></div>
      {selected && <div><dt>Source</dt><dd>{selected.simulated ? "Simulated supplier offer" : "Manually recorded reply"}</dd></div>}
    </dl>
    {groups.length > 0 && <details className="disclosure">
    <summary>Change the selected supplier offer</summary>
    <Panel title="Recorded offers" icon={Scale} description="Totals include transport. Availability comes from the replies you entered.">
      {groups.map(({ simulated, entries }) => <section key={String(simulated)} className="stack">
        <h3>{simulated ? "Simulated offers" : "Recorded replies · unverified"}</h3>
        <ul className="item-list offer-cards">{entries.map(({ offer, total, reason, usable, recommended, preference }) => <li key={offer.id}>
            <span><strong>{offer.supplier}</strong><small>{offer.simulated ? "Simulated offer" : "User-entered · unverified"} · {
              total === null ? "Invalid quantity or amount" : formatMoney(total, offer.currency) + " landed"
            }</small><small>{recommended ? "Recommended training offer · " : ""}{reason}</small>
            {preference.reason && <small>{preference.reason}</small>}</span>
            <button className="button secondary" disabled={!usable} aria-pressed={selected?.id === offer.id}
              onClick={() => {
                setError(null);
                change({ selectedOfferId: offer.id, quote: { ...draft.quote, unitCost: offer.unitCost, transport: offer.transport } });
              }}>{selected?.id === offer.id ? "Selected" : "Use offer"}</button>
          </li>)}</ul></section>)}
    </Panel></details>}
    </Panel>
    <div className="grid two quote-editor">
      <Panel title="Repair estimate" icon={Calculator} description={"Currency " + draft.currency + " · quantity " + (draft.quantity || "not set")}>
        <form className="stack" noValidate onSubmit={event => {
          event.preventDefault();
          setError(null);
          for (const { key, label } of fields) {
            try { parseMoney(draft.quote[key], draft.currency); }
            catch (issue) {
              const hint = draft.currency === "UGX" && draft.quote[key].includes(".") ? "UGX uses whole amounts. " : "";
              setError({ field: key, message: label + ". " + hint + errorMessage(issue) });
              const input = event.currentTarget.elements.namedItem(key);
              if (input instanceof HTMLInputElement) input.focus();
              return;
            }
          }
          try {
            onCalculate(calculateQuote(draft.quote, parseQuantity(draft.quantity), draft.currency));
            setLive(true);
          }
          catch (issue) { setError({ message: errorMessage(issue) }); }
        }}>
          <div className="fields two">
            {fields.map(({ key, label }) => <label key={key}>{label}
              <input required name={key} inputMode={draft.currency === "UGX" ? "numeric" : "decimal"} maxLength={18}
                aria-invalid={error?.field === key || undefined} aria-describedby={error?.field === key ? "quote-error" : undefined}
                value={draft.quote[key]} onChange={event => {
                setError(null);
                change({ quote: { ...draft.quote, [key]: event.target.value },
                  ...(key === "unitCost" || key === "transport" ? { selectedOfferId: "" } : {}) });
              }} />
            </label>)}
          </div>
          <button className={estimate && canSave ? "button secondary" : "button primary"}><Calculator size={17} aria-hidden />Calculate quotation</button>
          {error && <div id="quote-error"><Feedback error>{error.message}</Feedback></div>}
        </form>
      </Panel>
      <Panel title="Quotation summary" icon={ClipboardList} className="quote-summary" description="An estimate based on entered costs and charges.">
        {estimate ? <div className="stack">
          <PrintedQuotation identity={scope} quantity={String(parseQuantity(draft.quantity))} total={money(estimate.revenue)} />
          {selected?.simulated && <p className="simulation-note">Based on a simulated supplier offer.</p>}
          {selected && !selected.simulated && <p className="simulation-note">Provisional estimate from a user-entered reply.</p>}
          <dl className="totals" aria-live="polite">
            <div><dt>Sourcing cost</dt><dd>{money(estimate.sourcing)}</dd></div>
            <div><dt>Total repair cost</dt><dd>{money(estimate.cost)}</dd></div>
            <div className="customer-quotation"><dt>Customer quotation</dt><dd>{money(estimate.revenue)}</dd></div>
            <div><dt>Estimated gross profit</dt><dd>{money(estimate.profit)}</dd></div>
            <div><dt>Profit margin</dt><dd>{estimate.margin === null ? "Unavailable (zero revenue)" : estimate.margin.toFixed(1) + "%"}</dd></div>
          </dl>
          <details className="disclosure quote-breakdown"><summary>Detailed cost breakdown</summary>
            <dl className="workstation-facts">
              {fields.map(({ key, label }) => <div key={key}><dt>{label}</dt><dd>{money(parseMoney(draft.quote[key], draft.currency))}</dd></div>)}
            </dl>
          </details>
        </div> : <Empty>Calculate to see the customer charge, estimated profit and margin.</Empty>}
        <div className="actions">
          {onSave && <button className={estimate ? "button primary" : "button secondary"} onClick={onSave} disabled={!canSave}>{saveLabel}</button>}
          {estimate && <button type="button" className="button secondary" onClick={() => window.print()}><Printer size={17} aria-hidden />Print quotation</button>}
        </div>
        {onSave && !canSave && <div className="stack"><p className="hint">{account ? "Account saving is temporarily unavailable on this device." : "Turn on local history to keep this repair on this browser."}</p>
          <button type="button" className="button quiet" onClick={onSettings}>Open storage settings</button></div>}
        {saveStatus && <p className="hint" role="status">{saveStatus}</p>}
        {saveStatus && <button type="button" className="button quiet" onClick={onHistory}>View History</button>}
      </Panel>
    </div>
    </div>
    {onComplete && draft.partId && evaluateDemoFit(draft).verdict === "documented-compatible" &&
      <details className="disclosure"><summary>Record a repair outcome</summary><div className="stack">
        <p className="hint">Confirm this only after you have completed the repair and verified that it works.</p>
        <button type="button" className="button secondary" onClick={onComplete}>Confirm repair works</button>
        {feedbackStatus && <p role="status">{feedbackStatus}</p>}
      </div></details>}
  </>;
}
