export const maxImageBytes = 8 * 1024 * 1024;
const maxPixels = 16_000_000;
const maxCropSide = 1800;

export interface CropMargins {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export async function decodeLabel(file: File): Promise<ImageBitmap> {
  if (file.size < 12 || file.size > maxImageBytes) throw new Error("Use a PNG, JPEG or WebP image under 8 MB.");
  const bytes = new Uint8Array(await file.slice(0, 24).arrayBuffer());
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp = String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (!png && !jpeg && !webp) throw new Error("This file is not a supported PNG, JPEG or WebP image.");
  if (png && bytes.length === 24 && String.fromCharCode(...bytes.slice(12, 16)) === "IHDR") {
    const header = new DataView(bytes.buffer);
    if (header.getUint32(16) * header.getUint32(20) > maxPixels) {
      throw new Error("This image exceeds 16 megapixels. Resize it and try again.");
    }
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("This image could not be opened."); });
  if (bitmap.width * bitmap.height > maxPixels) {
    bitmap.close();
    throw new Error("This image exceeds 16 megapixels. Resize it and try again.");
  }
  return bitmap;
}

export function drawCrop(bitmap: ImageBitmap, margins: CropMargins, canvas: HTMLCanvasElement): void {
  const x = Math.floor(bitmap.width * margins.left / 100);
  const y = Math.floor(bitmap.height * margins.top / 100);
  const width = Math.max(1, Math.floor(bitmap.width * (100 - margins.left - margins.right) / 100));
  const height = Math.max(1, Math.floor(bitmap.height * (100 - margins.top - margins.bottom) / 100));
  const scale = Math.min(1, maxCropSide / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image preview is unavailable in this browser.");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, x, y, width, height, 0, 0, canvas.width, canvas.height);
}

export async function recogniseLabel(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const started = performance.now();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(25_000)]);
  deadline.throwIfAborted();
  let worker: Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>> | undefined;
  let stopWaiting = () => {};
  let finished = false;
  const abort = new Promise<never>((_, reject) => {
    const onAbort = () => reject(deadline.reason);
    deadline.addEventListener("abort", onAbort, { once: true });
    stopWaiting = () => deadline.removeEventListener("abort", onAbort);
  });
  let failWorker: (reason: unknown) => void = () => {};
  const failure = new Promise<never>((_, reject) => { failWorker = reject; });
  const recognition = (async () => {
    const { createWorker, OEM, PSM } = await import("tesseract.js");
    deadline.throwIfAborted();
    const origin = window.location.origin;
    const activeWorker = await createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: origin + "/ocr/worker.min.js",
      corePath: origin + "/ocr",
      langPath: origin + "/ocr",
      workerBlobURL: false,
      cacheMethod: "none",
      errorHandler: failWorker,
    });
    if (finished || deadline.aborted) {
      await activeWorker.terminate();
      deadline.throwIfAborted();
      throw new Error("The label reader did not initialize.");
    }
    worker = activeWorker;
    await activeWorker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const { data } = await activeWorker.recognize(canvas);
    return { text: data.text, confidence: data.confidence, elapsedMs: Math.round(performance.now() - started) };
  })();
  try {
    return await Promise.race([recognition, abort, failure]);
  } finally {
    finished = true;
    stopWaiting();
    await worker?.terminate().catch(() => {});
  }
}
