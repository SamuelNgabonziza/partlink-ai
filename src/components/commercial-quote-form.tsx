"use client";

import { useActionState, type ReactNode } from "react";
import { saveCommercialQuote } from "../app/account/quotations/actions";
import type { QuoteAction } from "../workflow/commercial-quotation";
import { Feedback } from "./ui";

export function CommercialQuoteForm({ actor, requestId, operationId, version, action, submit, confirmation, children }: {
  actor: string; requestId: string; operationId: string; version: number; action: QuoteAction;
  submit: string; confirmation: string; children?: ReactNode;
}) {
  const [state, save, pending] = useActionState(saveCommercialQuote, {});
  return <form action={save} className="stack" aria-busy={pending}>
    <input type="hidden" name="actor" value={actor} />
    <input type="hidden" name="requestId" value={requestId} />
    <input type="hidden" name="operationId" value={operationId} />
    <input type="hidden" name="version" value={version} />
    <input type="hidden" name="action" value={action} />
    {children}
    <label className="check"><input type="checkbox" name="confirmed" value="yes" required />{confirmation}</label>
    {state.error && <Feedback error>{state.error}</Feedback>}
    <div><button type="submit" className="button secondary" disabled={pending}>{pending ? "Saving…" : submit}</button></div>
  </form>;
}
