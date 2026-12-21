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

export function drawCrop(bitmap: ImageBitmap, trim: CropMargins, canvas: HTMLCanvasElement, rotation = 0): void {
  const margins = [trim,
    { left: trim.top, top: trim.right, right: trim.bottom, bottom: trim.left },
    { left: trim.right, top: trim.bottom, right: trim.left, bottom: trim.top },
    { left: trim.bottom, top: trim.left, right: trim.top, bottom: trim.right },
  ][rotation] ?? trim;
  const x = Math.floor(bitmap.width * margins.left / 100);
  const y = Math.floor(bitmap.height * margins.top / 100);
  const width = Math.max(1, Math.floor(bitmap.width * (100 - margins.left - margins.right) / 100));
  const height = Math.max(1, Math.floor(bitmap.height * (100 - margins.top - margins.bottom) / 100));
  const scale = Math.min(1, maxCropSide / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  canvas.width = rotation % 2 ? targetHeight : targetWidth;
  canvas.height = rotation % 2 ? targetWidth : targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image preview is unavailable in this browser.");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(rotation * Math.PI / 2);
  ctx.drawImage(bitmap, x, y, width, height, -targetWidth / 2, -targetHeight / 2, targetWidth, targetHeight);
}

function enhancedCrop(input: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  canvas.width = input.width;
  canvas.height = input.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return input;
  context.drawImage(input, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  const histogram = new Uint32Array(256);
  for (let index = 0; index < data.length; index += 4) {
    const grey = Math.round(data[index]! * 0.2126 + data[index + 1]! * 0.7152 + data[index + 2]! * 0.0722);
    histogram[grey] = (histogram[grey] ?? 0) + 1;
    data[index] = grey;
  }
  const percentile = (fraction: number) => {
    let count = 0;
    for (let tone = 0; tone < histogram.length; tone++) {
      count += histogram[tone]!;
      if (count >= data.length / 4 * fraction) return tone;
    }
    return 255;
  };
  const low = percentile(0.005);
  const high = percentile(0.995);
  const darkBackground = percentile(0.5) < 112;
  if (high - low < 12) return input;
  for (let index = 0; index < data.length; index += 4) {
    const grey = Math.max(0, Math.min(255, (data[index]! - low) * 255 / (high - low)));
    const value = darkBackground ? 255 - grey : grey;
    data[index] = data[index + 1] = data[index + 2] = value;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

type Reading = { text: string; confidence: number };

export async function recogniseLabel(canvas: HTMLCanvasElement, signal: AbortSignal,
  shouldRetry: (read: Reading) => boolean = () => false) {
  const started = performance.now();
  // A first scan loads the OCR engine and language data before recognition starts.
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(75_000)]);
  deadline.throwIfAborted();
  let worker: Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>> | undefined;
  let first: Reading | undefined;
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
      workerPath: origin + "/ocr/worker-bootstrap.js",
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
    first = { text: data.text, confidence: data.confidence };
    if (!shouldRetry(first)) return { ...first, passes: 1 };
    deadline.throwIfAborted();
    await activeWorker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const second = await activeWorker.recognize(enhancedCrop(canvas));
    const text = [...new Set([first.text.trim(), second.data.text.trim()])].join("\n");
    return { ...first, text, passes: 2 };
  })();
  try {
    const result = await Promise.race([recognition, abort, failure]);
    return { ...result, elapsedMs: Math.round(performance.now() - started) };
  } catch (error) {
    if (first && !signal.aborted) return { ...first, passes: 1, elapsedMs: Math.round(performance.now() - started) };
    if (deadline.aborted && !signal.aborted) {
      throw new Error("Label reading took too long. Check your connection, retry, or type the identifier.");
    }
    throw error;
  } finally {
    finished = true;
    stopWaiting();
    await worker?.terminate().catch(() => {});
  }
}
