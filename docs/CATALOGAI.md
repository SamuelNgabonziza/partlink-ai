# CatalogAI · Phase 9A

Open **CatalogAI** from the signed-in profile menu. Upload a UTF-8 CSV or paste delimited text. Preview extraction, check the mapped columns, and review the original and normalized fields. Confirm the rows you want to keep, record the source and basis for private use, and save. Find saved records in CatalogAI or by searching in PartVision. Select **Check in PartGraph** to see the source and compatibility assessment.

## Data and evidence

- The sample and committed evaluation set contain original, synthetic examples. Private imports require a source and a private-use attestation. Keep restricted OEM material out of the demo and repository.
- The original cells, line number and headings stay with the owner. Optional provenance references are displayed as text. Imported cost, stock and configuration are reported values.
- Column proposals use aliases, character bigram overlap and bounded value patterns. Search gives precedence to part identifiers and models before ranking partial or similar text. Similarity never supplies fit evidence.
- PartGraph requires an exact manufacturer, model or registered alias, part identifier and category match to independently reviewed evidence. The existing evaluator checks configuration entered by the user. An import cannot set those values, author assertions or change a public release. Real imports can reference an active approved release when available. Synthetic imports use separately labelled demo evidence.

## Local evaluation

Reproduce with `node --test tests/catalogai.test.mjs`. Expected fields and queries are in the [synthetic evaluation dataset](../tests/fixtures/catalogai-evaluation.mjs).

| Check | Result |
|---|---|
| Exact normalized fields, including expected blanks | 36/36 across four lists. Three were unseen relative to the UI sample. |
| Duplicate, conflicting and distinct identities | 6/6 |
| Top-ranked candidate or expected abstention | 7/8. Search abstained on transposed model digits. |
| Independent PartGraph evidence | Conditional, compatible, mismatch and conflict preserved. A near identifier and an unsupported listing produced no trusted match. |

The set is small and synthetic. It measures these regression cases. Genkit’s flow and evaluation tooling was reviewed. The import uses a local interface and reproducible Node tests, so it needs no provider, model service or new dependency. [Genkit flows](https://genkit.dev/docs/js/flows/) · [Genkit evaluation](https://genkit.dev/docs/js/evaluation/)

## Migration and Phase 9B

The [migration](../supabase/migrations/20261205090000_catalogai_private_imports.sql) creates a separate owner-scoped table. Owner-only reads and inserts require a permanent account. The application verifies session and origin and validates imports before an atomic insert. The unique index catches concurrent duplicate saves. Two isolated PostgreSQL 17.12 replays passed. The reviewed migration was applied to `partlink-ai-dev` on 5 December 2026 after the approved credentialed dry run. [Hosted verification](PARTGRAPH_9B.md#catalogai-migration-review)

CatalogAI accepts 50 rows per batch and searches the first 2,000 reviewed records per account. It retains one record per normalized manufacturer, model and part identifier. Phase 9B adds ranked configuration questions and evidence-backed alternatives on the existing catalogue. Publication remains a separate rights and evidence review. [Phase 9B migration review and evaluation](PARTGRAPH_9B.md)
