"use client";

import { useActionState } from "react";
import { initialFormState } from "../auth/input";
import { manageMarketplacePhoto } from "../app/account/supplier/inventory/actions";

export function MarketplacePhotoForm({ listing, owner, inventory }: { listing: string; owner: string; inventory: string }) {
  const [state, action, pending] = useActionState(manageMarketplacePhoto, initialFormState);
  return <form className="stack" action={action}>
    <input type="hidden" name="listing" value={listing} />
    <input type="hidden" name="owner" value={owner} />
    <input type="hidden" name="inventory" value={inventory} />
    <label>Product photograph<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /></label>
    <p className="hint">JPEG, PNG, or WebP, up to 740 KB. The photo is public only while the listing is published.</p>
    <label className="check"><input type="checkbox" name="photoConsent" value="yes" required /> I confirm this change and have permission to publish any uploaded photograph.</label>
    {state.error && <p role="alert">{state.error}</p>}
    <div className="actions"><button type="submit" className="button primary" disabled={pending}>Publish photo</button>
      <button type="submit" name="photoAction" value="remove" className="button secondary" disabled={pending}>Remove photo</button></div>
  </form>;
}
