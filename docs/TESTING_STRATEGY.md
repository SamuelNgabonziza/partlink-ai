# Testing strategy

## Phase 2

Run `npm test` on Node 24.12 or later in the 24.x line. Run `npm ci` and `npm run typecheck` for strict static checks. Node executes erasable TypeScript and its runner executes the behavioural fixtures. TypeScript checks the source and checked-in catalogue separately. [Node.js TypeScript support](https://nodejs.org/download/release/latest-v24.x/docs/api/typescript.html)

| Invariant | Fixture coverage |
|---|---|
| Positive fits require exact configuration and traceable evidence | NFC and non-NFC touchpads, keyboard assembly, locale and backlight variants |
| Mismatch needs explicit evidence | NFC variants in both directions and a synthetic explicit negative assertion |
| Missing fields drive questions | Missing or null NFC, partially specified keyboard, and pending contrary evidence |
| Unsupported and insufficient remain distinct | Near-name model, unlisted part within a known model, assembly vs standalone, no reviewed pair, and invalid attributes |
| Conflicting eligible sources block positives | Isolated synthetic overlap, including known and partially known configurations |
| Ineligible evidence cannot drive a verdict | Draft, withdrawn, future-dated, expired, and local-only evidence in public mode |
| Catalogue data fails closed | Broken references, empty locators, unsupported condition values, wrong revision, invalid dates, and duplicate records or namespaced identifiers |

Synthetic assertions exist only in tests. Each case must assert outcome and, where applicable, decisive fields, evidence ID, locator, and revision. Test data and date are fixed. Documentation and runtime verifications stay distinct from later field research. [Validation plan](../research/VALIDATION_PLAN.md)

## Next phase

- Test manual and OCR/AI entry, candidate confirmation, supported and ambiguous fits, edited supplier enquiry and copy/share fallback, quote arithmetic, and opted-in local history.
- Include profit loss, zero revenue, invalid/overflow amounts, quantity, clear/reset history, unavailable storage, stale saved verdicts, timeouts and unsupported recognition. Use simulated quotes labeled as such.
- Exercise the actual responsive Next.js app in Playwright at mobile and desktop sizes. Check keyboard and screen-reader behavior, a constrained connection, and upload boundaries if enabled. Test sharing by inspecting the handoff contents without sending real messages.
- Re-run the evidence suite on every catalogue revision. Audit the public artifact for held records and raw third-party material. Hold release on any false documented fit or missing source locator.
