import { redirect } from "next/navigation";
import { currentAccount } from "../../auth/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { authConfig } from "../../auth/config";
import Link from "next/link";
import { Search, ArrowLeft } from "lucide-react";

export const metadata = {
  title: "Marketplace | PartLink AI",
  description: "Browse published electronic components and equipment from verified suppliers",
};

async function getProducts() {
  const config = authConfig();
  if (!config) return { products: [], pagination: { total: 0, totalPages: 1 } };

  const jar = await cookies();
  const client = createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => values.forEach(({ name, value, options }) => jar.set(name, value, options)),
    },
  });

  const { data, error, count } = await client
    .from("partlink_marketplace.supplier_products")
    .select(
      "id, manufacturer, model, part_number, name, category, specifications, condition, unit_price_minor, currency, stock_quantity, availability, image_urls, published_at, created_at",
      { count: "exact" },
    )
    .eq("status", "published")
    .eq("availability", "in-stock")
    .gt("stock_quantity", 0)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return { products: [], pagination: { total: 0, totalPages: 1 } };

  return { products: data ?? [], pagination: { total: count ?? 0, totalPages: 1 } };
}

export default async function MarketplacePage() {
  const account = await currentAccount();
  if (!account) return redirect("/auth/sign-in");

  const { products, pagination } = await getProducts();

  return (
    <main className="min-h-screen bg-background py-12 px-4">
      <div className="max-w-7xl mx-auto">
        <header className="mb-8">
          <div className="flex flex-col sm:flex-row items-start sm-items-center justify-between gap-4 mb-6">
            <div>
              <h1 className="text-3xl font-bold text-foreground">
                Marketplace
              </h1>
              <p className="text-muted-foreground text-sm">
                Browse published electronic components and equipment
              </p>
            </div>
            <div className="flex gap-2">
              <Link href="/account/workspace" className="button secondary">
                <ArrowLeft size={16} aria-hidden /> Back to Workspace
              </Link>
            </div>
          </div>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {products.length === 0 ? (
            <div className="col-span-full text-center py-12">
              <p className="text-muted-foreground text-sm">
                No products published yet.
              </p>
              <p className="text-sm mt-2">
                Suppliers can add products from the Workspace → Add Product page.
              </p>
            </div>
          ) : products.map((product: any) => {
            const price =
              product.unit_price_minor > 0
                ? `${(product.unit_price_minor / 100).toLocaleString()} ${product.currency}`
                : "Price on request";

            return (
              <Link
                href={`/marketplace/${product.id}`}
                key={product.id}
                className="group rounded-xl border border-border overflow-hidden hover:border-primary transition-colors"
              >
                <div className="aspect-square w-full rounded-t-lg group-hover:opacity-90 overflow-hidden">
                  {product.image_urls && product.image_urls.length > 0 ? (
                    <img
                      src={product.image_urls[0]}
                      alt={product.name}
                      loading="lazy"
                      className="w-full h-48 object-cover transition-opacity"
                    />
                  ) : (
                    <div className="w-full h-48 bg-gradient-to-b from-muted/30 to-muted/20 flex items-center justify-center">
                      <svg className="w-8 h-8 text-muted-foreground" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M17 3a1 1 0 0 1 1 1v8a1 1 0 0 1-2 0V4a1 1 0 0 1 2 0zm-4 0a1 1 0 0 1 1 1v8a1 1 0 0 1-2 0V4a1 1 0 0 1 2 0zm4 3a1 1 0 1 1 0 2h1a1 1 0 1 1 0 2h-1a1 1 0 0 1 0-2h-1zm1.5 6.5a1 1 0 1 0 0 2h1a1 1 0 1 1 0 2h-1a1 1 0 0 1 0-2zm-6-4a1 1 0 0 1 2 0v2a1 1 0 1 1-2 0V3a1 1 0 0 1 2 0zm0 3.5a1 1 0 1 1 0 2h1a1 1 0 1 1 0 2h-1a1 1 0 0 1 0-2zm1.5 6.5a1 1 0 1 0 0 2h1a1 1 0 1 1 0 2h-1a1 1 0 0 1 0-2zm4.5-4a1 1 0 1 1 0 2h1a1 1 0 1 1 0 2h-1a1 1 0 0 1 0-2zm3.5 3a1 1 0 1 1 0 2h1a1 1 0 1 1 0 2h-1a1 1 0 0 1 0-2zm1.5-6.5a1 1 0 1 1 0 2h1a1 1 0 1 1 0 2h-1a1 1 0 0 1 0-2zm4.5-8a1 1 0 1 1 0 2h1a1 1 0 1 1 0 2h-1a1 1 0 0 1 0-2zm0-4a1 1 0 1 1 0 2h1a1 1 0 1 1 0 2h-1a1 1 0 0 1 0-2z" fill="currentColor" />
                      </svg>
                    </div>
                  )}
                </div>
                <div className="p-4 flex flex-col flex-1">
                  <h3 className="text-sm font-medium line-clamp-2">{product.name}</h3>
                  <p className="text-xs text-muted-foreground line-clamp-1">{product.model || product.part_number || ""}</p>
                  <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-xs font-semibold">{price}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded text-caption">{product.category}</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground line-clamp-1">
                    {product.stock_quantity > 0 ? `${product.stock_quantity} in stock` : "Out of stock"}
                  </p>
                </div>
              </Link>
            );
          })}
        </section>

        {pagination.totalPages > 1 && (
          <div className="mt-8 text-center text-sm text-muted-foreground">
            Showing {products.length} of {pagination.total} products
          </div>
        )}
      </div>
    </main>
  );
}