"use client";

import { useState, type ReactNode } from "react";
import { orderPersonalOffers } from "../workflow/part-adapt";
import type { offerRankingContext } from "../workflow/reverse-sourcing";
import { updateAccountRanking, useAccountRanking } from "./use-part-adapt";

export function PersonalizedOffers({ owner, rows, cards }: {
  owner: string;
  rows: (ReturnType<typeof offerRankingContext> & { id: string })[];
  cards: ReactNode[];
}) {
  const ranking = useAccountRanking(owner);
  const [status, setStatus] = useState("");
  return <>
    <div className="sourcing-cards">{orderPersonalOffers(rows, ranking).map(({ row, index, preference }) => <div className="stack" key={row.id}>
      {cards[index]}
      {preference.reason && <p className="hint">{preference.reason}</p>}
      {ranking.enabled && row.supplierId && ranking.supplierId !== row.supplierId &&
        <button type="button" className="button quiet" onClick={() => {
          const saved = updateAccountRanking(owner, current => ({ ...current, supplierId: row.supplierId ?? undefined }));
          setStatus(saved ? "Supplier preference saved on this browser." : "Supplier preference could not be saved.");
        }}>Prefer this supplier</button>}
    </div>)}</div>
    {status && <p role="status">{status}</p>}
  </>;
}
