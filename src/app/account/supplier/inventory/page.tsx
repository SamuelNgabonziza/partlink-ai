import Link from "next/link";
import { Package, Boxes } from "lucide-react";
import { founderPreview } from "../../../../auth/founder-preview.mjs";
import { photosEnabled } from "../../../../database/marketplace-photos";
import { MarketplacePhotoForm } from "../../../../components/marketplace-photo-form";
import { AuthShell } from "../../../../components/auth-shell";
import { VerifiedSessionNotice } from "../../../../components/auth-form";
import { Feedback, Panel } from "../../../../components/ui";
import { QuickPublishProduct } from "../../../../components/quick-publish-product";
import { InventoryPartForm } from "../../../../components/inventory-part-form";
import { InventoryEditor } from "../../../../components/inventory-editor";
import { accountProfile, requireAccount } from "../../../../auth/server";
import { workspaceIdentity } from "../../../../auth/workspace-identity";
import type { InventoryPage } from "../../../../database/supplier-inventory";
import { uuid } from "../../../../sync/contracts";
import { availabilityLabels, readInventorySearch, stockFilters } from "../../../../supplier/inventory";
import { formatMoney, isCurrency } from "../../../../workflow/quotation";
import "./inventory.css";

export const metadata = { title: "Supplier inventory | PartLink AI", robots: { index: false, follow: false } };
type Search = { q?: string; stock?: string; page?: string; edit?: string; saved?: string; photo?: string; add?: string; added?: string; published?: string; quick?: string };
const when = (value: string) => new Intl.DateTimeFormat("en-UG", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala",
}).format(new Date(value));
const base = "/account/supplier/inventory";

export default async function Inventory({ searchParams }: { searchParams: Promise<Search> }) {
  const { auth, user } = await requireAccount();
  const [params, account, business] = await Promise.all([
    searchParams, accountProfile(auth.client, user),
    auth.client.from("supplier_business_profiles").select("verification_status").eq("user_id", user.id).maybeSingle(),
  ]);
  const { q, filter, page } = readInventorySearch(params);
  const show = Boolean(account?.profile && business.data && !business.error);
  const [list, selected] = show ? await Promise.all([
    auth.client.rpc("list_supplier_inventory", { p_search: q, p_filter: filter, p_page: page }),
    uuid(params.edit) ? auth.client.from("supplier_inventory_rows").select("*").eq("owner_id", user.id).eq("id", params.edit).maybeSingle() : null,
  ]) : [null, null];
  const data = list?.error ? null : list?.data as unknown as InventoryPage | undefined;
  const record = selected?.data;
  const stockIds = [...new Set([...(data?.rows.map(row => row.id) ?? []), ...(record ? [record.id] : [])])];
  const stockResult = stockIds.length ? await auth.client.rpc("read_inventory_reservations", { p_stock: stockIds }) : null;
  const stock = stockResult?.data as Record<string, { reserved: number; available: number; fulfilled: number }> | null;
  const selectedStock = record ? stock?.[record.id] : undefined;
  const stored = record ? await auth.client.from("supplier_inventory").select("marketplace,listing_id").eq("catalogue_id", record.id).maybeSingle() : null;
  const projection = stored?.data?.marketplace;
  const publication = projection && typeof projection === "object" && !Array.isArray(projection) ? projection : null;
  const eligible = business.data?.verification_status === "verified" &&
    Boolean(account?.supplierProfile && account.roles.includes("supplier"));
  function link(next: number, edit?: string) {
    const search = new URLSearchParams({ q, stock: filter, page: String(next) });
    if (edit) search.set("edit", edit);
    return base + "?" + search;
  }

  return <AuthShell title="Supplier inventory" description="Manage stock and offers for parts reviewed in your private catalogue."
    identity={workspaceIdentity(user, account?.profile?.display_name)} showWorkspaceLink={false}>
    <VerifiedSessionNotice owner={user.id} />
    <div className="stack inventory">
      <div className="actions">
        <Link href="/account/supplier" prefetch={false}>Supplier business profile</Link>
        {show && <><Link href={base + "?quick=1"} prefetch={false}>Publish product with photo</Link>
          <Link href={base + "?add=1"} prefetch={false}>Add one part</Link>
          <Link href="/account/catalogue" prefetch={false}>Import CSV with CatalogAI</Link>
          <Link href="/supplier-offers" prefetch={false}>View marketplace</Link></>}
      </div>
      {business.error || !account ? <Feedback error>Inventory access could not be loaded. Refresh to try again.</Feedback>
        : !show ? <p>Save your <Link href="/account/supplier" prefetch={false}>supplier business profile</Link> to manage stock.</p>
        : !data ? <Feedback error>Inventory records could not be loaded. Refresh to try again.</Feedback> : <>
          {params.published === "1" && <Feedback>Product published to the marketplace! Consumers can now see it on Home and Marketplace.</Feedback>}
          {params.added === "1" && <Feedback>Reviewed part added. Open it to record stock and a selling price.</Feedback>}
          {((params.quick === "1" || (!params.add && !record && data.summary.total === 0)) && eligible) && <Panel title="Publish a product to the marketplace" icon={Package}
            description="Upload a product photo, set your price, discount note, and stock, and publish directly to the consumer catalog.">
            <QuickPublishProduct owner={user.id} />
          </Panel>}
          {params.add === "1" && <Panel title="Add a part" icon={Package}
            description="The part will be saved to your private catalogue. You can then enter its stock and selling price.">
            <p><Link href={link(page)} prefetch={false}>Close add part form</Link></p>
            <InventoryPartForm owner={user.id} />
          </Panel>}
          {params.photo === "saved" && <Feedback>Photograph published.</Feedback>}
          {params.photo === "removed" && <Feedback>Photograph removed.</Feedback>}
          {params.saved === "1" && record && <Feedback>Inventory saved.</Feedback>}
          {params.edit && !record && <Feedback error>This catalogue record is unavailable.</Feedback>}
          {record && <Panel title="Edit inventory" icon={Package} description={"Editing " + record.part_number}>
            <p><Link href={link(page)} prefetch={false}>Close inventory editor</Link></p>
            {selectedStock && <p>Physical stock {record.quantity} · Reserved {selectedStock.reserved} · Available to order {selectedStock.available} · Fulfilled {selectedStock.fulfilled}</p>}
            <InventoryEditor key={record.id + ":" + record.revision} item={record} owner={user.id}
              mayPublish={eligible && record.rights === "original"}
              marketplaceName={typeof publication?.name === "string" ? publication.name : record.category}
              declaresFit={publication?.declares_fit === true} />
            {photosEnabled() && !founderPreview(process.env) && record.published && eligible && stored?.data?.listing_id &&
              <MarketplacePhotoForm listing={stored.data.listing_id} owner={user.id} inventory={record.id} />}
          </Panel>}
          <dl className="inventory-totals">
            <div><dt>Total catalogue records</dt><dd>{data.summary.total}</dd></div>
            <div><dt>Available</dt><dd>{data.summary.available}</dd></div>
            <div><dt>Unavailable or untracked</dt><dd>{data.summary.unavailable}</dd></div>
            <div><dt>Low stock</dt><dd>{data.summary.low}</dd></div>
          </dl>
          {data.recent.length > 0 && <Panel title="Recently updated" icon={Boxes}>
            <ul className="item-list">{data.recent.map(row => <li key={row.id}>
              <Link href={link(page, row.id)} prefetch={false}>Edit {row.part_number}</Link>
              <time dateTime={row.updated_at}>{when(row.updated_at)}</time>
            </li>)}</ul>
          </Panel>}
          <Panel title="Catalogue stock" icon={Package} description="Low stock means 1 to 5 units on a part marked in stock.">
            <form method="get" action={base} className="inventory-search">
              <label>Search stock<input name="q" type="search" maxLength={120} defaultValue={q}
                placeholder="Manufacturer, model or part number" /></label>
              <label>Filter stock<select name="stock" defaultValue={filter}>
                {Object.entries(stockFilters).map(([code, title]) => <option key={code} value={code}>{title}</option>)}
              </select></label>
              <button className="button secondary" type="submit">Apply filters</button>
            </form>
            <p role="status">{data.totalFound} matching records</p>
            {stockResult?.error && <Feedback error>Reservation totals are temporarily unavailable.</Feedback>}
            {data.rows.length ? <ul className="item-list inventory-rows">{data.rows.map(row => <li key={row.id}>
              <div><strong>{row.part_number}</strong> · {row.manufacturer} {row.model}<br />
                {row.quantity === null ? "Stock not recorded" : row.quantity + " units"}
                {row.availability && Object.hasOwn(availabilityLabels, row.availability) ? " · " + availabilityLabels[row.availability as keyof typeof availabilityLabels] : ""}
                {row.price_minor !== null && isCurrency(row.currency) ? " · " + formatMoney(row.price_minor, row.currency) : ""}
                {" · "}{row.published ? "Published" : "Private"}
                {row.availability === "in-stock" && row.quantity !== null && row.quantity <= 5 && <strong> · Low stock</strong>}<br />
                {stock?.[row.id] && <><small>Reserved {stock[row.id]!.reserved} · Available to order {stock[row.id]!.available} · Fulfilled {stock[row.id]!.fulfilled}</small><br /></>}
                <time dateTime={row.updated_at}>{when(row.updated_at)}</time>
              </div>
              <Link href={link(page, row.id)} prefetch={false} aria-label={"Edit inventory for " + row.part_number}>Edit inventory</Link>
            </li>)}</ul> : <p>{data.summary.total ? "No parts match these filters." : "Add a part in CatalogAI and confirm the reviewed record to start tracking stock."}</p>}
            {(page > 1 || data.totalFound > page * 20) && <nav className="actions" aria-label="Inventory pages">
              {page > 1 && <Link href={link(page - 1)} prefetch={false}>Previous page</Link>}
              <span>Page {page}</span>
              {page < 10000 && data.totalFound > page * 20 && <Link href={link(page + 1)} prefetch={false}>Next page</Link>}
            </nav>}
          </Panel>
        </>}
    </div>
  </AuthShell>;
}
