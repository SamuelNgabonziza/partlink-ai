import { publishedPhotoIds } from "../../database/marketplace-photos";
import Link from "next/link";
import { ArrowRight, Cpu, Gauge, Package, Search, Wrench } from "lucide-react";
import { redirect } from "next/navigation";
import { ApplicationFrame } from "../../components/application-frame";
import { Feedback } from "../../components/ui";
import { HomeGreeting } from "../../components/home-greeting";
import { experience } from "../../auth/input";
import { accountProfile, requireAccount } from "../../auth/server";
import { findMarketplaceOffers } from "../../database/marketplace";
import { marketplaceSearch } from "../../supplier/marketplace";
import { MarketplaceCard } from "../../components/marketplace-card";
import "../supplier-offers/marketplace.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Home | PartLink AI", robots: { index: false, follow: false } };

export default async function Home({ searchParams }: { searchParams: Promise<{ status?: string; view?: string; images?: string }> }) {
  const { auth, user } = await requireAccount();
  const record = await accountProfile(auth.client, user);
  if (record && !record.profile?.display_name.trim()) redirect("/onboarding");
  const query = await searchParams;
  const list = query.view === "list";
  const showImages = query.images !== "off";
  const supplier = Boolean(record?.roles.includes("supplier"));
  const technician = record?.roles.includes("technician") || experience(user.user_metadata.account_experience) === "technician";
  const homeView = (useList: boolean, useImages: boolean) =>
    "/home?" + new URLSearchParams({ view: useList ? "list" : "grid", images: useImages ? "on" : "off" });
  const offers = await findMarketplaceOffers(marketplaceSearch({ sort: "recent" }).query).catch(() => null);
  const photoIds = showImages && offers?.length ? await publishedPhotoIds(offers.slice(0, 6).map(row => row.listing_id)) : new Set<string>();
  return <ApplicationFrame label="Home">
    <main className="market-home">
      <div className="home-greeting">
        {record?.profile?.display_name ? <HomeGreeting name={record.profile.display_name} /> : <h1>Welcome to PartLink</h1>}
        {query.status === "profile-saved" && <Feedback>Profile saved.</Feedback>}
        {query.status === "password-updated" && <Feedback>Password updated.</Feedback>}
      </div>
      <section className="home-search" aria-label="Marketplace search">
        <form action="/supplier-offers">
          <label className="sr-only" htmlFor="home-search">Search marketplace products</label>
          <input id="home-search" type="search" placeholder="Search products or parts" name="q" maxLength={120} />
          <button className="button primary"><Search size={18} aria-hidden /> Search</button>
        </form>
      </section>
      <nav className="home-categories" aria-label="Equipment categories">
        {[{ label: "Multimeters", q: "multimeter", Icon: Gauge }, { label: "Keyboards", category: "keyboard", Icon: Cpu },
          { label: "Soldering", q: "soldering", Icon: Wrench }].map(({ label, q, category, Icon }) =>
          <Link key={label} href={"/supplier-offers?" + new URLSearchParams(q ? { q } : { category: category! })} prefetch={false}>
            <Icon size={18} aria-hidden /><strong>{label}</strong>
          </Link>)}
      </nav>
      <section className="home-listings" aria-labelledby="published-title">
        <header><h2 id="published-title">Recent marketplace listings</h2><Link href="/supplier-offers?sort=recent" prefetch={false}>Browse marketplace <ArrowRight size={17} aria-hidden /></Link></header>
        {Boolean(offers?.length) && <nav className="home-view-options" aria-label="Product display">
          <Link href={homeView(false, showImages)} aria-current={!list ? "true" : undefined} prefetch={false}>Grid</Link>
          <Link href={homeView(true, showImages)} aria-current={list ? "true" : undefined} prefetch={false}>List</Link>
          <Link href={homeView(list, !showImages)} prefetch={false}>{showImages ? "Hide photos" : "Show photos"}</Link>
        </nav>}
        {!offers?.length ? <div className="home-empty"><Package size={32} aria-hidden />
          <h3>{offers ? "No published products yet" : "Marketplace listings are temporarily unavailable"}</h3>
          <p>{offers ? "Suppliers’ published products will appear here. You can still search the marketplace or identify a part." : "Open the marketplace to try again."}</p>
          <div className="actions"><Link className="button primary" href="/supplier-offers" prefetch={false}>Browse marketplace</Link>
            {supplier ? <Link className="button secondary" href="/account/supplier/inventory" prefetch={false}>Manage inventory</Link> :
              <Link className="button secondary" href="/account/workspace#repair/identify" prefetch={false}>Identify a component</Link>}</div>
        </div> : <ul className="home-product-grid" data-view={list ? "list" : "grid"}>{offers.slice(0, 6).map(offer =>
          <MarketplaceCard key={offer.listing_id} offer={offer} photo={photoIds.has(offer.listing_id)} hidePhotos={!showImages} recent />)}</ul>}
      </section>
      <nav className="home-links" aria-label="Recent work">
        {technician && <><Link href="/account/workspace#repair/identify" prefetch={false}>Identify a component</Link>
          <Link href="/account/workspace#history" prefetch={false}>Repair history</Link></>}
        {supplier && <><Link href="/account/supplier" prefetch={false}>Supplier profile</Link>
          <Link href="/account/supplier/inventory" prefetch={false}>Manage inventory</Link>
          <Link href="/account/catalogue" prefetch={false}>Import catalogue</Link></>}
        <Link href="/account/quotations" prefetch={false}>Your quotations</Link><Link href="/account/orders" prefetch={false}>Your orders</Link>
      </nav>
    </main>
  </ApplicationFrame>;
}
