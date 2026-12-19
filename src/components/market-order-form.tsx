"use client";

import { useActionState } from "react";
import { saveOrder } from "../app/account/orders/actions";
import type { OrderAction } from "../workflow/market-order";
import { Feedback } from "./ui";

export function MarketOrderForm({ actor, id, operation, action, version, label, confirmation }: {
  actor: string; id: string; operation: string; action: OrderAction | "place"; version: number; label: string; confirmation: string;
}) {
  const [state, submit, pending] = useActionState(saveOrder, {});
  return <form action={submit} className="stack" aria-busy={pending}>
    <input type="hidden" name="actor" value={actor} /><input type="hidden" name="id" value={id} />
    <input type="hidden" name="operation" value={operation} /><input type="hidden" name="version" value={version} />
    <input type="hidden" name="action" value={action} />
    {action === "arrange" && <label>Fulfilment update<textarea name="note" required maxLength={300} rows={2} /></label>}
    <label className="check"><input type="checkbox" name="confirmed" value="yes" required />{confirmation}</label>
    {state.error && <Feedback error>{state.error}</Feedback>}
    <div><button type="submit" className="button secondary" disabled={pending}>{pending ? "Saving…" : label}</button></div>
  </form>;
}
