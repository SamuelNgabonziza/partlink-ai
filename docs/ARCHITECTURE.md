# Architecture

**Approved direction:** Next.js App Router and TypeScript for the responsive web product. Phase 2 uses a framework-independent, local TypeScript library. The SHIP app can remain static-compatible if identification runs on-device. A hosted adapter would require a server runtime and separate approval. [Next.js App Router](https://nextjs.org/docs/app) · [Static export](https://nextjs.org/docs/app/guides/static-exports)

## Module boundaries

| Module | Interface | Ownership |
|---|---|---|
| PartVision | `identify(input, signal) → IdentificationResult` | Extract identifier candidates and ask the technician to confirm. Treat output as an untrusted suggestion. |
| Catalogue | `loadCatalogue(revision) → Catalogue` | Read an immutable, versioned snapshot. Phase 2 imports a typed local fixture. A future adapter may fetch a reviewed projection from PostgreSQL. |
| PartGraph | `createCompatibilityEngine(snapshot, policy).evaluate(query) → CompatibilityResult` | Own validity, evidence, and exact-model/part verdicts. No AI, UI, storage, network, or implicit time. |
| PartRadar | `draftEnquiry(input, result) → EnquiryDraft` | Produce editable previews and a user-initiated clipboard or OS share action. Derive fit language from the engine result. |
| RepairIQ | `calculateQuote(input) → QuoteBreakdown` | Compute cost, customer price, profit and margin from explicit values. Never infer a price or actual stock. |
| PartAdapt | `loadPreferences / savePreferences / listJobs / saveJob / deleteJob / clearHistory` | Persist opted-in preferences and repair history on this browser. Store versioned snapshots of IDs and results. |

The application coordinates these boundaries. A confirmed model and component selection restricts candidate retrieval. PartGraph evaluates each candidate independently. PartRadar takes the result and the user's request details. RepairIQ uses manually entered quotes, then PartAdapt saves only opted-in records. Catalogue status and user job location never alter the decision logic.

Use one app and pure domain functions. A small structured catalogue needs neither a graph database nor an embedding service. Keep browser-specific adapters at the UI boundary and any future hosted model credentials in server-only code. Delay Supabase until shared edits, cross-device sync, authenticated supplier requests, or access controls are needed. PostgreSQL relations can represent model-to-part assertions and sources without changing PartGraph's contract.

## Failure and evolution

Unrecognized text, AI timeout, missing variants, stale catalogue, storage denial, and cancelled sharing are ordinary states. Manual lookup remains usable. A failure to share offers copy fallback. Storage errors leave the in-session job intact and explain that it was not saved. A different catalogue revision requires re-evaluation before treating a saved verdict as current.

Use an immutable public snapshot and revisioned private data later. Never bundle the Phase 2 local fixture into a public build. Release requires a filtered and approved data artifact. Keep future PWA caches public-only and versioned. Avoid adding offline service workers, sync, or background jobs before their failure and update paths can be tested. [Data contract](DATABASE.md) · [Security](SECURITY.md)
