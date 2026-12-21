import sharp from "sharp";

export const photoInputLimit = 740_000;

export async function optimizeMarketplacePhoto(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size < 12 || file.size > photoInputLimit) {
    throw new Error("Choose a JPEG, PNG, or WebP photo smaller than 740 KB.");
  }
  try {
    const photo = sharp(new Uint8Array(await file.arrayBuffer()), { limitInputPixels: 16_000_000, failOn: "warning" });
    const data = await photo.metadata();
    if (!["jpeg", "png", "webp"].includes(data.format) || (data.pages ?? 1) !== 1) throw new Error("Unsupported image");
    const optimized = await photo.rotate().resize({ width: 1000, height: 1000, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 77 }).toBuffer();
    if (optimized.length > 786432) throw new Error("Image exceeds storage limit");
    return optimized;
  } catch {
    throw new Error("This image could not be optimized. Try a smaller, still JPEG, PNG, or WebP.");
  }
}
