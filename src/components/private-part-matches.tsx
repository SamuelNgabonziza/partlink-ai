import Link from "next/link";
import { marketplacePartLink } from "../supplier/marketplace";
import type { PrivatePartSummary } from "../catalogue/private-reader";

export function PrivatePartMatches({ parts, comparison = [], onToggle }: {
  parts: readonly (PrivatePartSummary & { reason?: string })[];
  comparison?: readonly string[];
  onToggle?: (id: string) => void;
}) {
  return <ul className="item-list catalogue-matches">{parts.map(part => <li key={part.id}>
    <span><strong>{part.partNumber}</strong><small>{part.manufacturer} · {part.model} · {part.category}</small>
      <small>{part.rights === "synthetic" ? "Synthetic demonstration" : "Private imported record"}{part.reason && " · " + part.reason}</small></span>
    <div className="actions">
      {onToggle && <label className="check"><input type="checkbox" checked={comparison.includes(part.id)}
        disabled={comparison.length >= 2 && !comparison.includes(part.id)} onChange={() => onToggle(part.id)} />
        Compare<span className="sr-only"> {part.partNumber}</span></label>}
      <Link className="button secondary" href={"/account/catalogue/" + part.id} prefetch={false}>Check in PartGraph <span className="sr-only">{part.partNumber}</span></Link>
      {part.rights === "original" && <Link href={marketplacePartLink({ manufacturer: part.manufacturer, model: part.model,
        part: part.partNumber, category: part.category })} prefetch={false}>Find published offers <span className="sr-only">for {part.partNumber}</span></Link>}
    </div>
  </li>)}</ul>;
}
