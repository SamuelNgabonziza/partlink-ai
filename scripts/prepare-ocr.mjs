import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const tesseract = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(createRequire(require.resolve("tesseract.js")).resolve("tesseract.js-core"));
const language = dirname(require.resolve("@tesseract.js-data/eng"));
const target = fileURLToPath(new URL("../public/ocr/", import.meta.url));
await mkdir(target, { recursive: true });
await Promise.all([
  copyFile(new URL("./ocr-worker-bootstrap.js", import.meta.url), join(target, "worker-bootstrap.js")),
  copyFile(join(tesseract, "dist", "worker.min.js"), join(target, "worker.min.js")),
  copyFile(join(tesseract, "dist", "worker.min.js.LICENSE.txt"), join(target, "worker.min.js.LICENSE.txt")),
  copyFile(join(language, "4.0.0_best_int", "eng.traineddata.gz"), join(target, "eng.traineddata.gz")),
  copyFile(join(core, "LICENSE"), join(target, "core-LICENSE")),
  ...["", "-simd", "-relaxedsimd"].map(variant => {
    const file = "tesseract-core" + variant + "-lstm.wasm.js";
    return copyFile(join(core, file), join(target, file));
  }),
]);
