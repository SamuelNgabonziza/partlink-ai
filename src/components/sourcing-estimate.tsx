"use client";

import { useState } from "react";
import { QuotePanel } from "./quote-panel";
import type { RepairDraft } from "../workflow/repair-draft";
import type { calculateQuote } from "../workflow/quotation";

export function SourcingEstimate({ initial }: { initial: RepairDraft }) {
  const [draft, setDraft] = useState(initial);
  const [result, setResult] = useState<ReturnType<typeof calculateQuote> | null>(null);
  return <QuotePanel draft={draft} change={patch => { setDraft({ ...draft, ...patch }); setResult(null); }}
    onCalculate={setResult} result={result} />;
}
