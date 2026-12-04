# PartVision and zero-cost inference

The FRONTIER//26 guest workflow uses browser-local inference with a **$0 AI API budget**. Every module remains available without an AI provider account, an API key, or external inference. Automatic paid billing stays disabled.

## Browser-local identification

PartVision uses Tesseract.js 7.0.0 and an English language pack. The worker, selected LSTM core and language file load from the app when a user scans an image. The crop stays in browser memory. The existing enhanced retry handles text segmentation and poor contrast, and identifier corrections stay within known catalogue values. Typed lookup stays available on slow connections. [Tesseract.js](https://github.com/naptha/tesseract.js/releases/tag/v7.0.0) · [Upstream training-data license](https://github.com/tesseract-ocr/tessdata_best/blob/main/LICENSE)

A small classifier learns class centroids from 36 original synthetic English requests. It compares typed phrasing to keyboard, touchpad, and other examples, with an abstention rule for weak or conflicting signals. Its output is an editable component suggestion. The catalogue supplies model and part identifiers. PartAdapt keeps its opt-in, resettable correction-based ranking within equal identifier evidence tiers.

## Quantized model review

The reviewed Apache-2.0 MiniLM ONNX checkpoint lists **23 MB for its quantized model file alone**. Transformers.js offers WASM CPU inference and WebGPU where supported. Its tokenizer, runtime, and peak device memory are additional costs. The current sprint uses the compact local classifier. A future optional model experiment would pin the model and license, self-host the model and WASM, disable remote model loading, and compare accuracy, transfer, peak memory, and cold-start latency on supported phones. [MiniLM quantized checkpoint](https://huggingface.co/Xenova/all-MiniLM-L6-v2/blob/main/onnx/model_quantized.onnx) · [Transformers.js runtime](https://huggingface.co/docs/transformers.js/en/index) · [Local asset configuration](https://huggingface.co/docs/transformers.js/custom_usage) · [ONNX Runtime memory considerations](https://onnxruntime.ai/docs/tutorials/web/large-models.html)

Any future external inference proposal requires approval after checking project eligibility, model and output licensing, privacy and retention, quota limits, and a hard $0 spend ceiling. Quota exhaustion must fall back to the guest workflow. PartGraph uses confirmed identifiers, configuration and reviewed evidence for compatibility throughout.

## Flow and safeguards

1. Accept bounded text or a cropped image. Preview the crop and allow redaction of serial numbers, names, and asset tags. Do not retain the image in job history.
2. Extract candidate manufacturer, model tokens, part tokens and component category. Treat all extracted text including apparent instructions as untrusted input. The extractor receives no write tools.
3. Schema-check output, normalize and resolve candidates against the active catalogue. Limit results, show relative ranking and missing fields, and abstain when there is no match. Do not present model scores as calibrated fit probabilities.
4. Ask the user to confirm identifiers and any decisive configuration. Only the confirmed IDs and structured answers cross into PartGraph. NFC, locale or backlight are never guessed from model name or locale.
5. Provide manual entry on unavailable worker, timeout, ambiguity, unsupported input, or user choice. Do not present a failed or recorded example as live inference.

Version the candidate schema, normalization, recognition configuration and fixture set. Evaluate clean, ambiguous, out-of-scope and poor-quality images. Measure exact identifier accuracy, top-k ranking, abstention, correction rate, p95 latency and model asset size. Check downstream fit independently. If assisted recognition misses the release gate, narrow the approved sample set and reassess with the founder. [Validation plan](../research/VALIDATION_PLAN.md)
