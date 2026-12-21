import Image from "next/image";
import { marketplacePhotoUrl, publishedPhotoIds } from "../../database/marketplace-photos";
import Link from "next/link";
import { Package, Search } from "lucide-react";
import { AuthShell } from "../../components/auth-shell";
import { Feedback, Panel } from "../../components/ui";
import { findMarketplaceOffers, type PublicSupplier } from "../../database/marketplace";
import { availabilityLabels, conditions } from "../../supplier/inventory";
import { marketplacePath, marketplaceSearch, marketplaceSort, marketplaceText, type SearchParams } from "../../supplier/marketplace";
import { currencies, formatMoney, isCurrency } from "../../workflow/quotation";

const matchLabels = { "exact-identifier": "Exact part identifier match", "potential-alternative": "Potential alternative",
  "search-result": "Published offer" };

function Select({ label, name, value, options, empty }: {
  label: string; name: string; value: string; options: Readonly<Record<string, string>>; empty?: string;
}) {
  return <label>{label}<select name={name} defaultValue={value}>
    {empty && <option value="">{empty}</option>}
    {Object.entries(options).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
  </select></label>;
}

export async function MarketplaceSearch({ params, path, supplier }: {
  params: SearchParams; path: string; supplier?: PublicSupplier;
}) {
  const filter = marketplaceSearch(params);
  const { form, issue, page } = filter;
  const advanced = Object.entries(form).some(([key, value]) => key !== "q" && value && !(key === "sort" && value === "relevant"));
  const filtered = Boolean(form.q || advanced);
  const data = issue ? [] : await findMarketplaceOffers(filter.query).catch(() => null);
  const photoIds = await publishedPhotoIds(data?.slice(0, 20).map(offer => offer.listing_id) ?? []);
  return <AuthShell wide title={supplier?.supplier_name ?? "Supplier marketplace"}
    description={supplier ? "Verified supplier · " + supplier.locality + ", " + supplier.country_code :
      "Browse published parts from verified suppliers. Availability and prices are supplier-reported."}>
    <div className="stack marketplace">
      {supplier && <Link href={marketplacePath} prefetch={false}>All suppliers and offers</Link>}
      <Panel title="Find parts" icon={Search}>
        <form action={path} method="get" className="marketplace-filter" key={filter.url(path, page)}>
          <label className="marketplace-all">Search parts<input type="search" name="q" defaultValue={form.q} maxLength={120}
            placeholder="Model, part name or part number" /></label>
          <div className="actions marketplace-all"><button className="button primary">Search offers</button>
            {filtered && <Link href={path} prefetch={false}>Clear filters</Link>}</div>
          <details className="disclosure marketplace-all" open={advanced || Boolean(issue)}>
            <summary>More filters</summary>
            <div className="marketplace-filter">
          {Object.entries(marketplaceText).filter(([name]) => name !== "q").map(([name, label]) => <label key={name}>
            {label}<input type="text" name={name} defaultValue={form[name as keyof typeof marketplaceText]}
              maxLength={name === "part" ? 160 : 120} />
          </label>)}
          <Select label="Currency" name="currency" value={form.currency}
            options={Object.fromEntries(Object.keys(currencies).map(code => [code, code]))} empty="All currencies" />
          <label>Minimum price<input name="min" inputMode="decimal" maxLength={18} defaultValue={form.min} /></label>
          <label>Maximum price<input name="max" inputMode="decimal" maxLength={18} defaultValue={form.max} /></label>
          <Select label="Condition" name="condition" value={form.condition} options={conditions} empty="Any condition" />
          <Select label="Reported availability" name="availability" value={form.availability} options={availabilityLabels} empty="Any availability" />
          <Select label="Sort offers" name="sort" value={form.sort} options={marketplaceSort} />
          {(form.alternatives || (form.manufacturer && form.model && form.category && form.part)) &&
            <label className="check marketplace-all"><input name="alternatives" type="checkbox" value="1" defaultChecked={Boolean(form.alternatives)} />
              Include potential alternatives for this manufacturer, model and category</label>}
              <div className="marketplace-all">
                <p className="hint">Choose one currency to filter or sort by price.</p>
                <button className="button secondary">Apply filters</button>
              </div>
            </div>
          </details>
        </form>
        {issue && <Feedback error>{issue}</Feedback>}
      </Panel>
      <Panel title="Published offers" icon={Package}>
        {!issue && (data ? data.length ? <ul className="marketplace-wide marketplace-results">{data.slice(0, 20).map(offer => <li className="marketplace-card" key={offer.listing_id}>
            {photoIds.has(offer.listing_id) && <Image src={marketplacePhotoUrl(offer.listing_id)} alt={offer.component_name} width={420} height={260} unoptimized className="market-product-photo" />}
            <p className="hint">{matchLabels[offer.match]}</p>
            <h2><Link href={marketplacePath + "/" + offer.listing_id} prefetch={false}>{offer.component_name}</Link></h2>
            <p>{offer.manufacturer} · {offer.model} · <span translate="no">{offer.part_number}</span></p>
            <p><Link href={marketplacePath + "/suppliers/" + offer.supplier_id} prefetch={false}>{offer.supplier_name}</Link>
              {" · "}{offer.locality}, {offer.country_code}</p>
            <p>{conditions[offer.condition as keyof typeof conditions]} · {availabilityLabels[offer.availability as keyof typeof availabilityLabels]} (supplier-reported)</p>
            <p className="market-price">{isCurrency(offer.currency) && formatMoney(offer.price_minor, offer.currency)}</p>
            <p className="hint">{offer.supplier_declares_fit ? "Supplier-declared fit · Independent fit unconfirmed" : "Compatibility unconfirmed"}</p>
          </li>)}</ul> : <p>{page > 1 ? "There are no offers on this page." : filtered ? "No published offers match your search. Try an exact part number or broaden the search." : "No supplier offers are published yet. You can still identify a device or check a part in the repair assistant."}</p>
          : <Feedback error>Published offers could not be loaded. Refresh to try again.</Feedback>)}
        {!issue && data?.length === 0 && page === 1 && !filtered &&
          <Link href="/assistant" prefetch={false}>Get repair guidance</Link>}
        {!issue && data && (page > 1 || data.length > 20) && <nav className="actions" aria-label="Marketplace pages">
          {page > 1 && <Link href={filter.url(path, page - 1)} prefetch={false}>Previous page</Link>}
          <span>Page {page}</span>
          {page < 200 && data.length > 20 && <Link href={filter.url(path, page + 1)} prefetch={false}>Next page</Link>}
        </nav>}
      </Panel>
    </div>
  </AuthShell>;
}
