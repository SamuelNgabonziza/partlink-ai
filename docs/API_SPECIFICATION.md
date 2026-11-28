# Module and API contracts

Phase 2 implements a typed in-process query. Later MVP modules should use in-process contracts too, except for an explicitly approved server-side inference adapter. Proposed contracts below describe work for the next phase. [Engine entry point](../src/compatibility/engine.ts)

## Implemented PartGraph contract

Input: `{ modelId, partId, configuration? }`. IDs are canonical and exact. Configuration maps the selected model's field IDs to allowed string values or null. No automatic alias or fuzzy resolution occurs here. A factory receives the validated snapshot, decision date and local/public evaluation audience. The result carries a machine-readable verdict, explanation, sorted missing and invalid field IDs, eligible supporting or opposing evidence with locators, and catalogue revision.

| Verdict | When returned |
|---|---|
| `documented-compatible` | An eligible matching positive assertion exists and there is no unresolved competing opposition. |
| `conditional-compatibility` | Eligible evidence could establish fit, and missing deciding facts prevent a final result or may overturn a current claim. Conditions and missing fields are included. |
| `documented-mismatch` | An applicable explicit mismatch or deliberate OEM exclusion applies, without a matching or still-possible positive claim. |
| `insufficient-information` | The model is known and information is invalid, the part is unknown, or eligible evidence cannot settle the pair. A gap alone cannot yield a mismatch. |
| `conflicting-evidence` | Eligible support and opposition hold for the same query. Do not hand it to sourcing as a confirmed fit. |
| `unsupported-device` | The canonical model ID is absent from the active catalogue. |

Only verified, date-eligible assertions are used. Public mode withholds the whole pair if any active assertion cites a held source, so clearing only one side of a conflict cannot create a public fit. A future public snapshot must preserve this pair-level hold when removing restricted records. Results are stable for a fixed snapshot, as-of date, audience, and normalized user-confirmed input. Evaluate historical states using the historical snapshot. Evidence locations and unmet predicates can drive questions at the UI layer.

## Planned SHIP contracts

| Operation | Input → output |
|---|---|
| `identify` | Typed text or user-cropped image plus abort signal → ranked candidate IDs with reason, unresolved fields, and manual fallback status. No compatibility verdict. |
| `draftEnquiry` | Confirmed device/part or unresolved fields, quantity, condition preference and coarse area → edit-ready text and a fit or clarification label. No recipient, inventory or auto-send. |
| `calculateQuote` | Selected manual supplier quote, positive integer quantity, unit cost, shipping, other costs, actual labour cost, labour charge and parts charge → rounded display and exact breakdown in integer UGX. Landed cost = unit cost × quantity + shipping + other sourcing cost. Total cost adds labour and declared repair overhead. Customer charge = parts charge + labour charge. Profit = charge − total cost. Margin = profit ÷ charge when charge is positive. Prevent double-counting charges, negative inputs or arithmetic overflow. |
| `saveJob`, `loadJob`, `deleteJob`, `clearHistory` | Explicit opt-in and versioned device-local data → saved ID/status or storage-unavailable state. Jobs store no raw photos or full serial numbers. |
| `loadCatalogue` | Revision and audience → a validated snapshot, or unavailable. A future adapter can fetch an approved projection. |

If remote recognition is approved, add `POST /api/v1/identify` with a bounded image or text payload, explicit content types, request timeouts and rate limits. Use 400 for invalid input, 413 for oversized input, 415 for unsupported media, 429 for rate limits, and 503 for temporary provider failure. Return successful abstention as a normal response. Use `Cache-Control: no-store` and avoid logging image or request content. Validate provider outputs even if the provider enforces a schema. There are no public write endpoints in the local MVP. [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers) · [HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110)
