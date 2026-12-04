"use client";

import { useState } from "react";
import { Calculator, ClipboardList, Scale } from "lucide-react";
import { calculateQuote, formatMoney, parseMoney, parseQuantity } from "../workflow/quotation.ts";
import type { QuoteInput } from "../workflow/quotation.ts";
import type { RepairDraft } from "../workflow/repair.ts";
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

export function QuotePanel({ draft, change, onSave, canSave, result, onCalculate }: {
  draft: RepairDraft; change: (patch: Partial<RepairDraft>) => void; onSave: (() => void) | undefined; canSave: boolean;
  result: ReturnType<typeof calculateQuote> | null; onCalculate: (result: ReturnType<typeof calculateQuote>) => void;
}) {
  const [error, setError] = useState<{ message: string; field?: keyof QuoteInput } | null>(null);
  const money = (amount: number) => formatMoney(amount, draft.currency);
  const selected = draft.offers.find(offer => offer.id === draft.selectedOfferId);
  const groups = rankSupplierOffers(draft);
  return <>
    <Panel title="Compare recorded offers" icon={Scale} description="Landed prices reflect the current quantity and transport. Offers are never checked for stock.">
      {groups.length ? groups.map(({ simulated, entries }) => <section key={String(simulated)} className="stack">
        <h3>{simulated ? "Simulated offers" : "Recorded replies · unverified"}</h3>
        <ul className="item-list offer-cards">{entries.map(({ offer, total, reason, usable, recommended }) => <li key={offer.id}>
            <span><strong>{offer.supplier}</strong><small>{offer.simulated ? "Simulated offer" : "User-entered · unverified"} · {
              total === null ? "Invalid quantity or amount" : formatMoney(total, offer.currency) + " landed"
            }</small><small>{recommended ? "Recommended training offer · " : ""}{reason}</small></span>
            <button className="button secondary" disabled={!usable} aria-pressed={selected?.id === offer.id}
              onClick={() => {
                setError(null);
                change({ selectedOfferId: offer.id, quote: { ...draft.quote, unitCost: offer.unitCost, transport: offer.transport } });
              }}>{selected?.id === offer.id ? "Selected" : "Use offer"}</button>
          </li>)}</ul></section>) : <Empty>Add a supplier response in the sourcing step or enter costs directly below.</Empty>}
    </Panel>
    <div className="grid two">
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
          try { onCalculate(calculateQuote(draft.quote, parseQuantity(draft.quantity), draft.currency)); }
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
          <button className="button primary"><Calculator size={17} aria-hidden />Calculate quotation</button>
          {error && <div id="quote-error"><Feedback error>{error.message}</Feedback></div>}
        </form>
      </Panel>
      <Panel title="Quotation summary" icon={ClipboardList} className="quote-summary" description="An estimate based on entered costs and charges.">
        {result ? <div role="status" className="stack">
          {selected?.simulated && <p className="simulation-note">Based on a simulated supplier offer.</p>}
          {selected && !selected.simulated && <p className="simulation-note">Provisional estimate from a user-entered reply.</p>}
          <dl className="totals">
            <div><dt>Sourcing cost</dt><dd>{money(result.sourcing)}</dd></div>
            <div><dt>Total repair cost</dt><dd>{money(result.cost)}</dd></div>
            <div><dt>Customer quotation</dt><dd>{money(result.revenue)}</dd></div>
            <div><dt>Estimated gross profit</dt><dd>{money(result.profit)}</dd></div>
            <div><dt>Profit margin</dt><dd>{result.margin === null ? "Unavailable (zero revenue)" : result.margin.toFixed(1) + "%"}</dd></div>
          </dl>
        </div> : <Empty>Calculate to see the customer charge, estimated profit and margin.</Empty>}
        {onSave && <button className="button secondary" onClick={onSave} disabled={!canSave}>Save repair job</button>}
        {onSave && !canSave && <p className="hint">Turn on local repair history in Settings to save this job.</p>}
      </Panel>
    </div>
  </>;
}
