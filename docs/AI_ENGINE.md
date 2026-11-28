# PartVision identification plan

AI-assisted identification is required for the intended SHIP demo. This phase implements compatibility only. No model, provider, accuracy, latency, or cost has been verified.

## Recommended first implementation

Use browser-local OCR on user-cropped, rights-cleared labels, followed by deterministic identifier normalization and a search against allowed model and part IDs. Evaluate a lazy-loaded worker such as Tesseract.js. Keep language assets out of the initial lookup payload and benchmark startup on representative hardware. Apply bounded parsing to natural-language input. If free-text or difficult photos warrant it, compare a provider-backed structured extractor on the same held-out samples. Ship a working assisted route with typed fallback. A hosted route, credentials, cost, and data handling require separate approval. [Tesseract.js](https://github.com/naptha/tesseract.js) · [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs) · [Gemini image understanding](https://ai.google.dev/gemini-api/docs/image-understanding)

## Flow and safeguards

1. Accept bounded text or a cropped image. Preview the crop and allow redaction of serial numbers, names, and asset tags. Do not retain the image in job history.
2. Extract candidate manufacturer, model tokens, part tokens and component category. Treat all extracted text including apparent instructions as untrusted input. The extractor receives no write tools.
3. Schema-check output, normalize and resolve candidates against the active catalogue. Limit results, show relative ranking and missing fields, and abstain when there is no match. Do not present model scores as calibrated fit probabilities.
4. Ask the user to confirm identifiers and any decisive configuration. Only the confirmed IDs and structured answers cross into PartGraph. NFC, locale or backlight are never guessed from model name or locale.
5. Provide manual entry on unavailable worker, timeout, ambiguity, unsupported input, or user choice. Do not present a failed or recorded example as live inference.

Version the candidate schema, normalization, recognition configuration and fixture set. Evaluate clean, ambiguous, out-of-scope and poor-quality images and compare OCR/typed baselines with any hosted alternative. Measure exact identifier accuracy, top-k, abstention, correction rate, p95 latency, model asset size, and provider cost where applicable. Check downstream fit independently. If assisted recognition misses the release gate, narrow the approved sample set and reassess with the founder. [Validation plan](../research/VALIDATION_PLAN.md)
