"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const subscribe = () => () => {};
const documentReady = () => true;
const server = () => false;

export function QuotationPrintDocument({ title, children }: { title: string; children: ReactNode }) {
  const ready = useSyncExternalStore(subscribe, documentReady, server);
  if (!ready) return null;
  // A body-level portal uses the existing RepairIQ print isolation CSS.
  return createPortal(<article className="printable-quote" aria-labelledby="printed-quotation-title">
    <h1 id="printed-quotation-title">{title}</h1>
    {children}
  </article>, document.body);
}

export function PrintQuotationButton({ label = "Print quotation" }: { label?: string }) {
  return <button type="button" className="button secondary" onClick={() => window.print()}>{label}</button>;
}
