# Phase 3 pre-event work record

**Recorded 28 November 2026, Kampala time.** This work was completed before the published 4 December opening. The [Phase 2 baseline](PRE_EVENT_BASELINE.md) remains the historical record of the exact earlier snapshot. Keep a separate dated record for any new work completed during the competition and identify it in the submission. The eligibility and timing questions in the [roadmap](ROADMAP.md) remain open. [Official event rules](https://frontier26.devpost.com/rules)

## What changed

- Next.js App Router provides a local technician workspace with identification, fit review, sourcing, quotation, history, and settings. CSS tokens, labelled controls, focus handling, responsive layouts and error states are shared across views.
- PartVision reads a cropped label with browser-local Tesseract.js. A separate deterministic parser matches typed or recognized identifiers to the catalogue. Results remain suggestions until confirmed. The OCR model assets are loaded on demand from the local app.
- PartGraph uses the existing evaluator. The app imports an independently authored synthetic fixture that can exercise all six verdicts. The HP research catalogue, engine, and original 34 test cases were preserved. [Demo evidence](../public/demo-evidence.txt)
- PartRadar generates an editable draft. Copy and WhatsApp handoff preserve the training label. Users enter supplier responses themselves. The app does not send messages or verify availability.
- RepairIQ calculates landed cost, labour, customer charge, estimated gross profit, and margin. It compares manually recorded offers and uses integer minor units. UGX is the default. KES and USD use decimal precision with no conversion.
- PartAdapt remembers confirmed devices and saved jobs only when enabled. Preferences are explicit. Local storage errors fall back to session state. No photos or raw OCR transcriptions are stored.

## Dependencies and disclosure

Phase 3 used Codex, Next.js 16.4.6, React 19.3.1, TypeScript 5.9.3, Lucide, Tesseract.js 7 and packaged English data, ESLint, Playwright and axe. Node 24 runs the application and tests. Webpack with the matching SWC WebAssembly fallback supports this Windows environment, where application control blocks native SWC. The hardware identifiers and offer examples in the interface and browser tests are synthetic. HP's guide is referenced only in the pre-existing restricted research. No hosted AI model or supplier system was used. [Next.js installation](https://nextjs.org/docs/app/getting-started/installation) · [Tesseract.js](https://github.com/naptha/tesseract.js)

The browser-native TextDetector proposal would reduce shipped assets but is not a portable baseline. OCRAD.js offers a browser approach with a different recognition engine and licensing path. Tesseract.js was selected for its maintained worker API, configurable local assets and recognizer confidence. The benchmark validates this implementation on self-generated labels, with no claim of comparative or real-world OCR accuracy. [Shape Detection API proposal](https://github.com/WICG/shape-detection-api) · [OCRAD.js](https://github.com/antimatter15/ocrad.js) · [Local OCR installation](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md)

## Verification artifacts

The final run passed 50 Node tests, including the original 34, and five Playwright Chromium tests. Type checking, ESLint, production build, desktop and 320/360 CSS px mobile layout checks passed. Axe reported zero violations on the inspected dashboard, quotation, and mobile compatibility states. The website's actual WhatsApp delivery and physical mobile browser behaviour were not exercised. The browser intercepted the handoff before it reached WhatsApp.

The six synthetic labels produced five correct model candidate sets, four correct directly extracted model sets, and six correct part sets (two part-bearing labels and four expected empty sets). The two-model case lost the A14 candidate. In the clean case, the exact part number supplied the A14 candidate through a catalogue cross-reference. Processing ranged from 1.77 to 2.95 seconds on the tested browser run. No external or non-read network calls were observed during OCR.

The constrained profile recorded 161,143 transferred bytes, about 157 KiB, within the 250 KiB size target. Search was ready after 8.17 seconds and the scripted candidate search completed after 9.10 seconds. The proposed 3-second readiness target remains unmet. The text path requested no OCR assets.

- [OCR benchmark](../artifacts/phase3/ocr-benchmark.json) records exact model candidate and part sets against six self-authored PNGs, with individual timings and failures. It distinguishes model hits from candidates suggested by a part reference. Ambiguous, rotated, low-contrast, unknown and blank inputs are included. This is a small synthetic stress check and measures extraction for those inputs only.
- [Browser performance](../artifacts/phase3/browser-performance.json) records a single production-build run with cold cache, 360 CSS px viewport, throttled network and 4× CPU slowdown. Compare the transfer and search-ready time with the [PRD](PRD.md). The scan benchmark uses the local unthrottled browser with a fresh OCR worker for each image.
- Browser evidence includes [desktop overview](../artifacts/phase3/desktop-overview.png), [desktop OCR](../artifacts/phase3/desktop-label-ocr.png), [desktop fit](../artifacts/phase3/desktop-compatibility.png), [desktop quotation](../artifacts/phase3/desktop-quotation.png), [mobile overview](../artifacts/phase3/mobile-overview.png), and [mobile fit](../artifacts/phase3/mobile-compatibility.png).

## File inventory

The Phase 2 baseline files changed in this phase are README.md, AGENTS.md, .gitignore, package.json, package-lock.json and tsconfig.json. The original planning documents, restricted HP fixture, validator, engine, and compatibility tests still match the Phase 2 baseline hashes.

New app files are under src/app, src/components and src/workflow. The synthetic data lives in [demo.v1.ts](../data/catalogue/demo.v1.ts) and [demo-evidence.txt](../public/demo-evidence.txt). New infrastructure consists of next.config.mjs, eslint.config.mjs, playwright.config.ts, .env.example and scripts for launching Next, preparing OCR assets, and owning the browser-test server process. The new checks are tests/workflow.test.mjs and tests/browser/*.spec.ts. The screenshots and benchmark JSON files are under artifacts/phase3.

## Release gates

Keep the app local. Before a public or judge-facing release, confirm competition eligibility and timing, review licenses for shipped OCR assets, verify source permissions for any real catalogue, and measure recognition on a broader rights-cleared photo set. Check sharing on physical Android and iOS devices, screen-reader operation, and search load time on representative hardware. Field validation, a commercial supplier network, authenticated sync, and real inventory remain future work.
