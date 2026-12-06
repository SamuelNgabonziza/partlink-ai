import Link from "next/link";
import type { PrivatePartSummary } from "../catalogue/private-reader";

export function PrivatePartMatches({ parts }: { parts: readonly (PrivatePartSummary & { reason?: string })[] }) {
  return <ul className="item-list catalogue-matches">{parts.map(part => <li key={part.id}>
    <span><strong>{part.partNumber}</strong><small>{part.manufacturer} · {part.model} · {part.category}</small>
      <small>{part.rights === "synthetic" ? "Synthetic demonstration" : "Private imported record"}{part.reason && " · " + part.reason}</small></span>
    <Link className="button secondary" href={"/account/catalogue/" + part.id} prefetch={false}>Check in PartGraph <span className="sr-only">{part.partNumber}</span></Link>
  </li>)}</ul>;
}
