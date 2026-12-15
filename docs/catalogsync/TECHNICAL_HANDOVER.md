# CatalogSync local engineering handover

## Entry points

- `src/catalogue/catalogsync-contract.ts` validates the bounded wire-shaped JSON and projects permitted fields only.
- `src/catalogue/catalogsync-preview.ts` implements deterministic classification for wire fixtures and CatalogAI rows. It reuses existing CatalogAI normalization and identity for the browser profile.
- `src/components/catalogai.tsx` dynamically loads preview code after mapping. It mounts a row's editors and original cells only when its disclosure is open. The existing parser, owner-scoped reads and explicit reviewed save remain the workflow.
- `tests/catalogsync.test.ts` runs independently with `node --test tests/catalogsync.test.ts`. The default `npm test` includes it. Its fixture in `tests/fixtures/catalogsync-v1.1.ts` is independently authored and synthetic. `tests/browser/catalogai.spec.ts` exercises signed-in preview and save boundaries through the loopback fixture.

The raw export stays ignored at `docs/catalogsync/PartLink - CatalogSync V1.json`. Preserve it locally for provenance. Use `git check-ignore` before staging adjacent documents. Never force-add it, load it from application code, or copy it to `public/`. Use the synthetic TypeScript fixture for redistribution and tests. The digest and provenance are recorded in the [contract](CONTRACT.md).

## Accounting for the audited evaluation

| Ported scenario | Equivalent assertions |
| --- | ---: |
| Mixed catalogue | 20 |
| Empty input | 10 |
| Malformed payload | 11 |
| Malformed records | 10 |
| Batch over 100 | 11 |
| Field and nesting limits | 11 |
| Invalid request ID | 11 |
| Invalid source nesting | 11 |
| **Total** | **95** |

Each case checks the eight shared summary/status properties plus a request ID and ISO timestamp. The conditional assertions cover batch error codes and exact membership of rejected, duplicate or conflicting rows. The mixed case adds manufacturer alias normalization, retained currencies, blank specs, part identifier normalization and preservation, decimal amount parsing, and compatibility abstention. The timestamp assertion requires canonical ISO form. The local test adds separate checks for wire statuses, duplicate lineage, stable order, mixed currencies, stricter malformed values, overflow, decimal rounding, unsafe keys, byte limits, and app/wire row bounds. Browser tests assert no preview writes, explicit selection, private owner visibility and preservation of the PartGraph evidence boundary.

## Operational boundaries and next checkpoint

The local preview runs on the user's device, with no new runtime dependencies. Use only permissioned data and keep supplier claims separate from reviewed evidence. UI edits re-run local diagnostics. Declining to save leaves preview data unsaved. The existing save route, permissions, RLS and release process are unchanged.

The published n8n workflow is only an audited reference for this checkpoint. An external-processing adapter, consent UI, live validation, or activation requires separate scope and approval. The outstanding upstream questions include wrong-token rejection, non-empty live processing, credential/header redaction and logging retention. Expiry of n8n Cloud does not affect the local preview.

The production release review still needs the mobile startup regression, the inherited Zod and Jaeger advisories, and effective deployment telemetry verification. Use the paired Phase 10B browser profile to measure incremental startup impact, then assess the deployed reference independently. Check standalone preview latency, the deferred chunk, browser long tasks, request activity and owner-isolated save before proposing a release.
