# CatalogSync V1.1 local preview contract

CatalogSync prepares supplier observations for CatalogAI review. Processing is static TypeScript. A preview cannot save records, publish data, place orders, or establish compatibility. PartGraph uses independent evidence. The local implementation has no cloud adapter or webhook route.

## Audited provenance

The reference was the operator-supplied n8n Cloud export `PartLink - CatalogSync V1.json`, 46,800 bytes, with SHA-256 `c4c0f5c3935ad5acf45bf583fe94ab79fb266f00a26cb3b8dfd6e8222b8c9550`. The exported response declares `catalogsync.v1.1`. The workflow was inspected as data. Its credentials, endpoint metadata and original code are excluded from fixtures and build inputs.

The audited graph had a manual synthetic path and an authenticated POST path. Both used validation, normalization, grouping and structured output. The manual branch evaluated synthetic expectations. The webhook branch mapped results to HTTP status and a no-store response. The embedded evaluation did not exercise the transport or access controls.

## Local wire-shaped entry point

`previewCatalogSync(json, { requestId, processedAt })` is a pure function, with caller-supplied fallback ID and ISO timestamp. It returns `{ httpStatus, body }` for contract tests. These status numbers are values in memory and do not create an HTTP endpoint. Callers supply a valid ISO timestamp. A missing, null or empty input request ID falls back to the caller's permitted ID, then to `catalogsync-preview`.

| Input | Accepted shape and limits |
| --- | --- |
| JSON envelope | `{ request_id?, source?, records }`. UTF-8 byte length ≤ 256,000. Extra envelope fields are rejected. |
| `request_id` | Up to 64 ASCII letters, digits, dots, underscores, colons or hyphens. A supplied invalid identifier is replaced by the fallback in the error response. |
| `source` | Optional flat object of up to 10 entries. Values are null, booleans, bounded finite numbers or text up to 200 characters. Keys use the safe key grammar and are at most 60 characters. Source data stays out of the result. |
| `records` | Up to 100 objects for independent wire tests. A row cannot exceed 25 fields and unrecognized field names are rejected. The only accepted nested row object is `specs`. The accepted object shape has at most four levels below the root, counting the scalar spec value. |
| Required text | `supplier_record_id` (64), `supplier_name` (120), `manufacturer` (80), `component_name` (200), `part_number` (64). After normalization a part identifier must contain a letter or digit. |
| Other text | `category` (80), `device_model` (120), `condition` (40) are optional. `currency` is required, with at most eight input characters and one of `UGX`, `KES` or `USD` after normalization. `synthetic`, if present, is Boolean. |
| `price` | Positive finite value or a decimal string of up to 32 characters. At most nine whole and six fractional digits. Comma grouping must be conventional. Numeric inputs use their JavaScript decimal text representation. Use a decimal string when exact source precision matters. Exponent-form decimal text is rejected. |
| `quantity` | Optional integer from 0 to 999,999. A bounded string of digits is also accepted. Missing quantity stays null. |
| `specs` | Optional flat object of up to 30 keys, with keys up to 60 characters and string values up to 200. Scalar types are preserved. Numeric metadata and specs are bounded by `Number.MAX_SAFE_INTEGER` in magnitude. Normalized keys start with an ASCII letter and allow ASCII letters, digits, underscores, dots and hyphens. Reserved property names and colliding normalized spec keys are rejected. Blank values are omitted. |

### Normalization and result

- Normalize supported manufacturer, category and condition aliases. Collapse whitespace and standardize model casing and part-number separators for comparison. Retain original manufacturer and part strings in narrow, allowlisted output fields.
- Round price using integer minor-unit arithmetic and half-up rounding. UGX uses zero decimal places. KES and USD use two. Flag discarded nonzero precision and reject rounded zero or a result beyond the range. Never convert currencies or rank different currencies against one another.
- Exact duplicate fingerprints cover the normalized supplier identity, device and part, specs, quantity, condition, amount, currency and synthetic classification. Keep the first matching row and record stable, zero-based `record_index`, `row_id` and the first row's lineage. Candidate output preserves source order, including interleaved groups.
- Group wire rows by normalized manufacturer and part number. If non-null category, device model or supplied spec values disagree, hold unique rows from that group in `conflicting_records`. Missing specs do not imply disagreement or a value. A normalization collision across original part identifiers is reported separately and requires review. Equal keys do not justify merging source data.
- Emit `price_variances` for conflict-free groups with multiple distinct amount/currency pairs. Amounts retain their currencies. The flag has no statistical threshold. Missing specs, quantities and conditions do not create stock or fitness claims.
- Return `api_version`, `request_id`, `processing_timestamp`, `processing_status`, `error`, `total_records_received`, `summary`, `human_review_required`, `compatibility_note`, and lists for candidates, rejects, duplicates, conflicts, price variations and normalization collisions. A row reject includes reason codes and safe row references. Responses never carry entire input records, header values, source metadata or a raw request object. Synthetic classification is retained on candidates and conflict records.

| Result | Semantics |
| --- | --- |
| 200 and `empty` | A valid empty array. |
| 200 and `completed` | Rows classified without rejects, technical conflicts or identity collisions. Duplicate and price notices can still be present. |
| 200 and `completed_with_review` | Row rejection, technical conflict or identity collision requires review. |
| 400 and `rejected` | Malformed JSON or envelope, invalid request ID, or invalid source shape. |
| 413 and `rejected` | Row count or byte limit exceeded. |

The audited workflow had the same core duplicate, conflict and price rules but looser field projection, key handling, decimal parsing, quantity safety and ordering. Its HTTP response omitted the synthetic marker. Local output adds stable row IDs and collision diagnostics. Security hardening deliberately rejects some inputs the previous workflow could accept. The implementation does not claim live HTTP parity.

## CatalogAI application profile

The browser loads CatalogSync only after CSV mapping and passes `DraftImport` rows to `previewMappedCatalogue`. Existing limits remain 50 rows, 24 columns and 60,000 characters. `readPart` is the authority for app normalization and save eligibility. It still allows optional prices and the existing decimal precision and currency syntax. The wire money policy does not round or replace an app price.

Optional supplier name and supplier record ID are preview labels from the original columns. They distinguish offers without becoming saved-identity fields. This profile groups by PartLink's existing `partKey` of normalized manufacturer, model and part number. Different mapped source references remain distinct observations. The preview can show price observations alongside technical conflicts to aid review. It flags source identity collisions and conflicting supplied specs. It leaves every candidate selectable according to CatalogAI's existing review rules. The user can confirm at most one row for an identity and cannot replace an existing saved row through this import.

The optional supplier name and record ID still have limits of 120 and 64 characters. An invalid mapped annotation has its own warning and leaves the core part validation independent. The original value remains visible during review. If the reviewer saves the row, the flagged supplier cell is blanked in the submitted original columns. Valid annotations and other cells keep their existing behavior.

`POST /api/account/catalogue` remains the reviewed-save boundary. It validates the selected drafts, the permission basis and the account. Its existing atomic insert and Supabase owner-scoped unique index remain authoritative. Preview states and supplier diagnostics cannot grant publication rights or establish compatibility.
