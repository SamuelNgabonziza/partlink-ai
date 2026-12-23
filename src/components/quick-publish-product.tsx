"use client";

import { useActionState, useEffect, useRef } from "react";
import { publishQuickProduct } from "../app/account/supplier/inventory/actions";
import { initialFormState } from "../auth/input";
import { conditions } from "../supplier/inventory";
import { currencies } from "../workflow/quotation";

export function QuickPublishProduct({ owner }: { owner: string }) {
  const [state, action, pending] = useActionState(publishQuickProduct, initialFormState);
  const error = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state.error) error.current?.focus(); }, [state]);

  return <form action={action} className="auth-form" aria-busy={pending}>
    <input type="hidden" name="owner" value={owner} />
    {state.error && <div className="auth-message auth-error" role="alert" tabIndex={-1} ref={error}>{state.error}</div>}
    <div className="inventory-fields">
      <label>Product name<input name="marketplaceName" maxLength={120} required placeholder="e.g. 60W Soldering Iron Kit" /></label>
      <label>Brand / Manufacturer<input name="manufacturer" maxLength={160} required placeholder="e.g. Generic or Fluke" /></label>
      <label>Model<input name="model" maxLength={160} placeholder="e.g. 60W-Kit (optional)" /></label>
      <label>Part number / SKU<input name="partNumber" maxLength={160} placeholder="e.g. SL-60W-01 (optional)" /></label>
      <label>Category<input name="category" maxLength={160} required placeholder="e.g. Soldering, Multimeter, Keyboard" /></label>
      <label>Selling price<input name="price" inputMode="decimal" maxLength={18} required placeholder="e.g. 45000" /></label>
      <label>Currency<select name="currency" defaultValue="UGX">
        {Object.keys(currencies).map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>
      <label>Discount / Promo note (optional)<input name="discount" maxLength={60} placeholder="e.g. 10% off or Was 55,000 UGX" /></label>
      <label>Stock quantity<input name="quantity" type="number" min={1} max={1000000} defaultValue="5" required /></label>
      <label>Condition<select name="condition" defaultValue="new">
        {Object.entries(conditions).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
      </select></label>
    </div>
    <label>Product photograph (JPEG, PNG, or WebP)<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /></label>
    <button className="button primary" type="submit" disabled={pending}>{pending ? "Publishing product…" : "Publish product to marketplace"}</button>
  </form>;
}
