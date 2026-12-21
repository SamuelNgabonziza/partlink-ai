import { publishedPhotoIds } from "../../database/marketplace-photos";
import Link from "next/link";
import { ArrowRight, Cpu, Gauge, Package, Search, Store, Wrench } from "lucide-react";
import { redirect } from "next/navigation";
import { ApplicationFrame } from "../../components/application-frame";
import { Feedback } from "../../components/ui";
import { HomeGreeting } from "../../components/home-greeting";
import { accountProfile, requireAccount } from "../../auth/server";
import { findMarketplaceOffers } from "../../database/marketplace";
import { marketplaceSearch } from "../../supplier/marketplace";
import { MarketplaceCard } from "../../components/marketplace-card";
import "../supplier-offers/marketplace.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Home | PartLink AI", robots: { index: false, follow: false } };

export default async function Home({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { auth, user } = await requireAccount();
  const record = await accountProfile(auth.client, user);
  if (record && !record.profile?.display_name.trim()) redirect("/onboarding");
  const query = await searchParams;
  const offers = await findMarketplaceOffers(marketplaceSearch({ sort: "recent" }).query).catch(() => null);
  const photoIds = await publishedPhotoIds(offers?.slice(0, 6).map(row => row.listing_id) ?? []);
  return <ApplicationFrame label="Home">
    <main className="market-home">
      <div className="home-greeting">
        {record?.profile?.display_name ? <HomeGreeting name={record.profile.display_name} /> : <h1>Welcome to PartLink</h1>}
        <p>Find equipment and replacement parts from verified suppliers.</p>
        {query.status === "profile-saved" && <Feedback>Profile saved.</Feedback>}
        {query.status === "password-updated" && <Feedback>Password updated.</Feedback>}
      </div>
      <section className="home-search" aria-label="Marketplace search">
        <h2><Store size={25} aria-hidden /> Search the marketplace</h2>
        <form action="/supplier-offers">
          <label className="sr-only" htmlFor="home-search">Search marketplace products</label>
          <input id="home-search" type="search" placeholder="Search products or part numbers" name="q" maxLength={120} />
          <button className="button primary"><Search size={18} aria-hidden /> Search</button>
        </form>
      </section>
      <nav className="home-categories" aria-label="Equipment categories">
        {[{ label: "Multimeters", q: "multimeter", Icon: Gauge }, { label: "Keyboard replacements", category: "keyboard", Icon: Cpu },
          { label: "Soldering equipment", q: "soldering", Icon: Wrench }].map(({ label, q, category, Icon }) =>
          <Link key={label} href={"/supplier-offers?" + new URLSearchParams(q ? { q } : { category: category! })} prefetch={false}>
            <Icon size={30} aria-hidden /><strong>{label}</strong><ArrowRight size={18} aria-hidden />
          </Link>)}
      </nav>
      <section className="home-listings" aria-labelledby="published-title">
        <header><h2 id="published-title">Recent marketplace listings</h2><Link href="/supplier-offers?sort=recent" prefetch={false}>Browse marketplace <ArrowRight size={17} aria-hidden /></Link></header>
        {!offers?.length ? <div className="home-empty"><Package size={32} aria-hidden />
          <h3>{offers ? "No published products yet" : "Marketplace listings are temporarily unavailable"}</h3>
          <p>{offers ? "Suppliers’ published products will appear here. You can still search the marketplace or identify a part." : "Open the marketplace to try again."}</p>
          <div className="actions"><Link className="button primary" href="/supplier-offers" prefetch={false}>Browse marketplace</Link>
            <Link className="button secondary" href="/account/workspace#repair/identify" prefetch={false}>Identify a component</Link></div>
        </div> : <ul className="home-product-grid">{offers.slice(0, 6).map(offer =>
          <MarketplaceCard key={offer.listing_id} offer={offer} photo={photoIds.has(offer.listing_id)} recent />)}</ul>}
      </section>
      <nav className="home-links" aria-label="Recent work">
        <Link href="/account/workspace#history" prefetch={false}>Repair history</Link><Link href="/account/quotations" prefetch={false}>Your quotations</Link><Link href="/account/orders" prefetch={false}>Your orders</Link>
      </nav>
    </main>
  </ApplicationFrame>;
}
