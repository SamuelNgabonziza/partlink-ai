import Link from "next/link";
import { Package } from "lucide-react";
import { AuthShell } from "../../components/auth-shell";
import { Feedback, Panel } from "../../components/ui";
import { publicSupplierOffers } from "../../database/supplier-inventory";
import { availabilityLabels, conditions } from "../../supplier/inventory";
import { uuid } from "../../sync/contracts";
import { formatMoney, isCurrency } from "../../workflow/quotation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Public supplier offers | PartLink AI", robots: { index: false, follow: false } };

export default async function PublicOffers({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  const { after } = await searchParams;
  const data = await publicSupplierOffers(uuid(after) ? after : undefined).catch(() => null);
  const rows = data?.slice(0, 20);
  return <AuthShell title="Public supplier offers" description="Browse published selling prices and stock declarations. Check compatibility separately before buying."
    identity={null}>
    <Panel title="Published offers" icon={Package}>
      {rows ? rows.length ? <ul className="item-list">{rows.map(item => <li key={item.listing_id}>
        <div><strong>{item.part_number}</strong> · {item.manufacturer} {item.model}<br />
          {item.category} · {conditions[item.condition as keyof typeof conditions]} · {availabilityLabels[item.availability as keyof typeof availabilityLabels]}
        </div>
        <span>{isCurrency(item.currency) && formatMoney(item.price_minor, item.currency)}</span>
      </li>)}</ul> : <p>There are no public offers to display.</p>
        : <Feedback error>Public stock offers are unavailable. Try again later.</Feedback>}
      {data && data.length > 20 && <Link href={"/supplier-offers?after=" + encodeURIComponent(data[19]!.listing_id)}
        prefetch={false}>Next offers</Link>}
      {after && <p><Link href="/supplier-offers" prefetch={false}>Back to first offers</Link></p>}
    </Panel>
  </AuthShell>;
}
