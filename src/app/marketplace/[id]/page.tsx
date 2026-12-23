import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";

async function getProduct(id: string) {
  try {
    const res = await fetch(`/api/marketplace/products/${id}`, { cache: "no-store" });
    if (!res.ok) return null;
    const json = await res.json();
    return json.product;
  } catch {
    return null;
  }
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();

  const price =
    product.unit_price_minor > 0
      ? `${(product.unit_price_minor / 100).toLocaleString()} ${product.currency}`
      : "Price on request";

  const supplierName = product.supplier_profiles?.trading_name ?? "Verified supplier";
  const images: string[] = product.image_urls ?? [];

  return (
    <main className="min-h-screen bg-background py-12 px-4">
      <div className="max-w-6xl mx-auto">
        <Link href="/marketplace" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground mb-6 hover:text-foreground">
          <ArrowLeft size={16} aria-hidden /> Back to marketplace
        </Link>

        <div className="grid lg:grid-cols-2 gap-10">
          {/* Gallery */}
          <div className="space-y-3">
            <div className="aspect-square rounded-xl border border-border overflow-hidden bg-muted/20">
              {images.length > 0 ? (
                <img src={images[0]} alt={product.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                  No image provided
                </div>
              )}
            </div>
            {images.length > 1 && (
              <div className="grid grid-cols-4 gap-3">
                {images.slice(1, 5).map((src, i) => (
                  <div key={src + i} className="aspect-square rounded-lg border border-border overflow-hidden">
                    <img src={src} alt={`${product.name} ${i + 2}`} className="w-full h-full object-cover" />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Details */}
          <div className="space-y-6">
            <div>
              <span className="inline-block text-[11px] uppercase tracking-wide rounded-full bg-brand-soft text-accent px-3 py-1 mb-3">
                {product.category} · {product.condition}
              </span>
              <h1 className="text-3xl font-bold text-foreground">{product.name}</h1>
              <p className="text-muted-foreground mt-1">{product.manufacturer} · {product.model}</p>
            </div>

            <div className="rounded-xl border border-border p-5">
              <p className="text-2xl font-bold text-foreground">{price}</p>
              <p className="text-sm text-muted-foreground mt-1">
                {product.stock_quantity > 0 ? `${product.stock_quantity} in stock · ${product.availability}` : "Currently out of stock"}
              </p>
              <p className="text-sm text-muted-foreground mt-2">Sold by {supplierName}</p>
            </div>

            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-muted-foreground">Part number</dt><dd className="font-medium">{product.part_number}</dd></div>
              <div><dt className="text-muted-foreground">Category</dt><dd className="font-medium capitalize">{product.category}</dd></div>
              <div><dt className="text-muted-foreground">Condition</dt><dd className="font-medium capitalize">{product.condition}</dd></div>
              <div><dt className="text-muted-foreground">Availability</dt><dd className="font-medium capitalize">{product.availability}</dd></div>
            </dl>

            {product.specifications && Object.keys(product.specifications).length > 0 && (
              <div>
                <h2 className="font-semibold mb-2">Specifications</h2>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  {Object.entries(product.specifications).map(([k, v]) => (
                    <div key={k} className="flex justify-between border-b border-border/60 py-1">
                      <dt className="text-muted-foreground capitalize">{k.replaceAll("-", " ")}</dt>
                      <dd className="font-medium">{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <Link href={`/assistant?product=${encodeURIComponent(product.id)}`} className="button primary w-full text-center">
              Ask PartLink AI about this part
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}