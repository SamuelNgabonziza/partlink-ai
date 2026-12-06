"use client";

import { useActionState, type ReactNode } from "react";
import { changeSourcing } from "../app/account/sourcing/actions";
import { Feedback } from "./ui";

export function SourcingForm({ actor, requestId, operation, submit, confirmation, primary, children }: {
  actor: string; requestId: string; operation: string; submit: string; confirmation: string; primary?: boolean; children?: ReactNode;
}) {
  const [state, submitAction, pending] = useActionState(changeSourcing, {});
  return <form className="stack" action={submitAction}>
    <input type="hidden" name="actor" value={actor} />
    <input type="hidden" name="requestId" value={requestId} />
    <input type="hidden" name="action" value={operation} />
    {children}
    <label className="check"><input type="checkbox" name="confirmed" value="yes" required />{confirmation}</label>
    {state.error && <Feedback error>{state.error}</Feedback>}
    <div><button type="submit" className={"button " + (primary ? "primary" : "secondary")} disabled={pending}>
      {pending ? "Saving…" : submit}
    </button></div>
  </form>;
}
