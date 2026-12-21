import "server-only";

import { marketplaceClient } from "./marketplace";

export const photoBucket = "marketplace-photos";

export function photosEnabled() {
  return process.env.PARTLINK_MARKETPLACE_PHOTOS === "1";
}

export function marketplacePhotoUrl(id: string) {
  return "/api/marketplace/photo/" + encodeURIComponent(id);
}

export async function publishedPhotoIds(ids: string[]) {
  if (!photosEnabled() || !ids.length) return new Set<string>();
  try {
    const { data, error } = await marketplaceClient().rpc("marketplace_photo_ids", { p_listings: ids.slice(0, 20) });
    return new Set(error ? [] : data);
  } catch {
    return new Set<string>();
  }
}
