import { marketplaceClient } from "../../../../../database/marketplace";
import { photoBucket, photosEnabled } from "../../../../../database/marketplace-photos";
import { uuid } from "../../../../../sync/contracts";

const policy = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, { params }: { params: Promise<{ listing: string }> }) {
  const { listing } = await params;
  if (!photosEnabled() || !uuid(listing)) return new Response(null, { status: 404, headers: policy });
  try {
    const client = marketplaceClient();
    const path = await client.rpc("marketplace_photo_path", { p_listing: listing });
    if (!path.data || path.error) return new Response(null, { status: 404, headers: policy });
    const photo = await client.storage.from(photoBucket).download(path.data);
    if (photo.error || photo.data.type !== "image/webp" || photo.data.size > 786432) {
      return new Response(null, { status: 404, headers: policy });
    }
    const bytes = new Uint8Array(await photo.data.arrayBuffer());
    if (bytes.length < 12 || new TextDecoder().decode(bytes.subarray(0, 4)) !== "RIFF" ||
        new TextDecoder().decode(bytes.subarray(8, 12)) !== "WEBP") return new Response(null, { status: 404, headers: policy });
    return new Response(bytes, { headers: { ...policy, "Content-Type": "image/webp" } });
  } catch {
    return new Response(null, { status: 503, headers: policy });
  }
}
