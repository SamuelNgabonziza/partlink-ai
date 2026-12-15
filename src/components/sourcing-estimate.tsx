"use client";

import { useState } from "react";
import { QuotePanel } from "./quote-panel";
import type { QuotationIdentity } from "./quote-panel";
import type { RepairDraft } from "../workflow/repair-draft";
import type { calculateQuote } from "../workflow/quotation";

export function SourcingEstimate({ initial, identity }: { initial: RepairDraft; identity: QuotationIdentity }) {
  const [draft, setDraft] = useState(initial);
  const [result, setResult] = useState<ReturnType<typeof calculateQuote> | null>(null);
  return <QuotePanel draft={draft} identity={identity} change={patch => { setDraft({ ...draft, ...patch }); setResult(null); }}
    onCalculate={setResult} result={result} />;
}
