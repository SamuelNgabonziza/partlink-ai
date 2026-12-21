import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { optimizeMarketplacePhoto } from "../src/supplier/photo.ts";

test("product photo is optimized to still WebP and removes embedded metadata", async () => {
  const input = await sharp({ create: { width: 1250, height: 900, channels: 3, background: "#246" } })
    .withMetadata().jpeg().toBuffer();
  const result = await optimizeMarketplacePhoto(new File([input], "supplier.jpg", { type: "image/jpeg" }));
  const data = await sharp(result).metadata();
  assert.equal(data.format, "webp");
  assert.equal(data.width, 1000);
  assert.equal(data.exif, undefined);
  await assert.rejects(optimizeMarketplacePhoto(new File(["<svg>image content</svg>"], "invalid.png", { type: "image/png" })), /could not be optimized/);
  await assert.rejects(optimizeMarketplacePhoto(new File([new Uint8Array(740_001)], "large.jpg", { type: "image/jpeg" })), /740 KB/);
});
