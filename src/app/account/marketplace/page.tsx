"use client";

import { useState } from "react";
import Link from "next/link";

const CATEGORIES = [
  { value: "keyboard", label: "Keyboard" },
  { value: "touchpad", label: "Touchpad" },
  { value: "screen", label: "Screen / Display" },
  { value: "battery", label: "Battery" },
  { value: "motherboard", label: "Motherboard" },
  { value: "charger", label: "Charger / Power" },
  { value: "other", label: "Other" },
];

const CONDITIONS = [
  { value: "new", label: "New" },
  { value: "used", label: "Used" },
  { value: "refurbished", label: "Refurbished" },
  { value: "unspecified", label: "Unspecified" },
];

const AVAILABILITY = [
  { value: "in-stock", label: "In stock" },
  { value: "out-of-stock", label: "Out of stock" },
  { value: "backorder", label: "Back order" },
];

export default function AddProductPage() {
  const [form, setForm] = useState({
    manufacturer: "",
    model: "",
    partNumber: "",
    name: "",
    category: "",
    specifications: "",
    condition: "",
    unitPriceMinor: "",
    currency: "UGX",
    stockQuantity: "",
    availability: "",
    imageUrls: "",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    const specs: Record<string, string> = {};
    form.specifications.split(",").forEach((pair) => {
      const trimmed = pair.trim();
      if (!trimmed) return;
      const [k, ...rest] = trimmed.split(":");
      if (k && rest.length > 0) specs[k.trim()] = rest.join(":").trim();
    });

    const body = {
      manufacturer: form.manufacturer.trim(),
      model: form.model.trim(),
      partNumber: form.partNumber.trim(),
      name: form.name.trim(),
      category: form.category as any,
      specifications: specs,
      condition: form.condition as any,
      unitPriceMinor: Number(form.unitPriceMinor) || 0,
      currency: form.currency,
      stockQuantity: Number(form.stockQuantity) || 0,
      availability: form.availability as any,
      imageUrls: form.imageUrls.split(",").map(u => u.trim()).filter(Boolean),
    };

    try {
      const res = await fetch("/api/marketplace/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create product");
      setSuccess(`Product "${form.name}" published to marketplace!`);
      setForm({ manufacturer: "", model: "", partNumber: "", name: "", category: "", specifications: "", condition: "", unitPriceMinor: "", currency: "UGX", stockQuantity: "", availability: "", imageUrls: "" });
    } catch (err: any) {
      setError(err instanceof Error ? err.message : "Failed to create product");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-12 px-4">
      <Link href="/account/workspace" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground mb-6 hover:text-foreground">
        <span>←</span> Back to Workspace
      </Link>

      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Add Product</h1>
          <p className="text-muted-foreground text-sm">
            Publish a product to the consumer marketplace. Requires verified supplier account.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Supplier notice */}
          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex items-start gap-3 mb-3">
              <svg className="w-5 h-5 text-accent shrink-0 mt-0.5" viewBox="0 0 24 24"><path d="M13 16h-1v-4h-1v1h-5v2h1v4h3v-4h1v-1h-1zm1-9H6.4l-1.12-1.12c-.09-.09-.21-.14-.33-.14-.12 0-.24.04-.33.14l-1.12 1.12C2.96 6.54 3 6.69 3 6.81v9.38c0 .12-.04.27-.14.37l-2.25 2.25c-.1.1-.21.15-.33.15h-2c-.42 0-.78-.34-.78-.78V8c0-.53-.36-.97-.89-1.01l-.2-.02V7c0-.53.36-.97.89-1.01l.2-.02V4c0-.12.04-.27.14-.37l2.25-2.25C5.69 1.04 5.84 1 5.96 1H18c.12 0 .27.04.37.14l1.12 1.12c.09.09.14.21.14.33v3.63l.2.02c.53 0 .89.48.89 1.01v9c0 .42-.34.78-.78.78h-3c-.12 0-.23-.05-.33-.15l-2.25-2.25c-.1-.1-.14-.25-.14-.37V7c0-.12-.04-.27-.14-.37l-1.12-1.12c-.09-.09-.21-.14-.33-.14z" fill="currentColor"/></svg>
              <p className="text-sm">
                Only verified suppliers can publish products. Your products will appear in the consumer marketplace.
              </p>
            </div>
          </div>

          {/* Core identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label"><span className="label-text">Manufacturer</span></label>
              <input
                type="text"
                placeholder="e.g. HP, Dell, Lenovo"
                value={form.manufacturer}
                onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                required className="input input-bordered w-full"
              />
            </div>
            <div>
              <label className="label"><span className="label-text">Model</span></label>
              <input
                type="text"
                placeholder="e.g. EliteBook 840 G11"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                required className="input input-bordered w-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label"><span className="label-text">Part Number</span></label>
              <input
                type="text"
                placeholder="e.g. AX-T14-201"
                value={form.partNumber}
                onChange={(e) => setForm({ ...form, partNumber: e.target.value })}
                required className="input input-bordered w-full"
              />
            </div>
            <div>
              <label className="label"><span className="label-text">Product Name</span></label>
              <input
                type="text"
                placeholder="e.g. Replacement Touchpad Assembly"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required className="input input-bordered w-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="label"><span className="label-text">Category</span></label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                required className="select select-bordered w-full">
                <option value="">Select category</option>
                {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label"><span className="label-text">Condition</span></label>
              <select
                value={form.condition}
                onChange={(e) => setForm({ ...form, condition: e.target.value })}
                required className="select select-bordered w-full">
                <option value="">Select condition</option>
                {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label"><span className="label-text">Availability</span></label>
              <select
                value={form.availability}
                onChange={(e) => setForm({ ...form, availability: e.target.value })}
                required className="select select-bordered w-full">
                <option value="">Select availability</option>
                {AVAILABILITY.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </div>
          </div>

          {/* Price & stock */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="label"><span className="label-text">Unit Price (minor units)</span></label>
              <input
                type="number"
                placeholder="e.g. 8500000 for UGX 85,000.00"
                value={form.unitPriceMinor}
                onChange={(e) => setForm({ ...form, unitPriceMinor: e.target.value })}
                required className="input input-bordered w-full"
              />
              <p className="label-text text-[10px] text-muted-foreground">Whole cents/pence</p>
            </div>
            <div>
              <label className="label"><span className="label-text">Currency</span></label>
              <select
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                className="select select-bordered w-full">
                <option value="UGX">UGX</option>
                <option value="USD">USD</option>
                <option value="KES">KES</option>
              </select>
            </div>
            <div>
              <label className="label"><span className="label-text">Stock Quantity</span></label>
              <input
                type="number"
                value={form.stockQuantity}
                onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })}
                required className="input input-bordered w-full"
              />
            </div>
          </div>

          {/* Specs & images */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label"><span className="label-text">Specifications (key:value pairs)</span></label>
              <input
                type="text"
                placeholder="connector: wide, revision: B, dimensions: 10x5"
                value={form.specifications}
                onChange={(e) => setForm({ ...form, specifications: e.target.value })}
                className="input input-bordered w-full"
              />
              <p className="label-text text-[10px] text-muted-foreground">Comma-separated key:value pairs</p>
            </div>
            <div>
              <label className="label"><span className="label-text">Image URLs</span></label>
              <input
                type="text"
                placeholder="https://example.com/image1.jpg, https://example.com/image2.jpg"
                value={form.imageUrls}
                onChange={(e) => setForm({ ...form, imageUrls: e.target.value })}
                className="input input-bordered w-full"
              />
              <p className="label-text text-[10px] text-muted-foreground">Comma-separated image URLs (max 10)</p>
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-destructive/10 border border-destructive/50 p-4">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}
          {success && (
            <div className="rounded-lg bg-success/10 border border-success/50 p-4">
              <p className="text-sm text-success">{success}</p>
            </div>
          )}

          <button type="submit" disabled={loading} className="button primary">
            {loading ? "Publishing…" : "Publish Product"}
          </button>
        </form>

        <div className="border-t pt-6 mt-8">
          <p className="text-sm text-muted-foreground">
            After publishing, your product will appear in the consumer marketplace at
            <span className="text-sm font-medium">/marketplace</span>. Consumers can discover it and PartLink AI can guide buying decisions.
          </p>
        </div>
      </div>
    </div>
  );
}