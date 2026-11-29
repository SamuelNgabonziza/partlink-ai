
# Phase 5B work log

**28 November 2026 · Africa/Kampala · FRONTIER//26 development record.** Local feature branch `feature/phase-5b-database` starts from `f6a0282ae87171e8d362d848fb4c1bf615aa47c2`. This record describes new work after the baseline. The bundled SHIP workflow remains usable from a clean checkout with its labelled synthetic catalogue. This local database foundation prepares later account and synchronization work, which requires separate approval and testing.

## Decisions

- Keep one PostgreSQL database. Normalize private catalogue authoring data by revision and produce an immutable JSON projection that reuses the existing PartGraph contract. Revisit the single payload if reviewed catalogue size approaches 1 MiB or indexed server-side retrieval becomes necessary.
- Assign roles through trusted operator writes. Use owner-qualified foreign keys and RLS together. Keep repair ownership private and send suppliers only an explicit request scope. Revisit tenant assignments when a real technician handoff or supplier pilot defines consent and retention.
- Store quotation amounts as integer minor units with UGX as the default. Preserve manual reply provenance and require expiry for in-stock assertions.
- Define typed repositories and an opt-in public catalogue adapter. Keep hosted identity, publishing workflows and sync out of the running app during this phase. The app initiates no additional requests.

## Hosted read-only inspection

PostgreSQL 17.12 reported the standard Supabase managed schemas and extensions (`plpgsql`, `pg_stat_statements`, `uuid-ossp`, `pgcrypto`, `supabase_vault`). The `public` schema had zero relations and no application policies. The managed `rls_auto_enable` routine and the `ensure_rls` event trigger were present. The public Auth settings endpoint reported email sign-in and sign-up enabled, mailer auto-confirm off and anonymous sign-ins off. Hosted Auth settings were left as configured. Migration history was empty.

The `postgres` role has schema creation and Auth user ID reference privileges. The `anon` and `authenticated` roles cannot create objects in `public` and lack RLS bypass. Existing default table ACLs still gave `postgres`-created public tables `MAINTAIN`, `REFERENCES`, `TRIGGER` and `TRUNCATE` for browser roles and `service_role`. The migration removes those role-specific defaults and explicitly revokes on each app relation before granting access. The separate full default ACL for `supabase_admin` stays outside the app boundary. The app migrations require `postgres` and leave managed objects alone.

## Database relationships

```mermaid
erDiagram
  AUTH_USERS ||--o| PROFILES : identifies
  PROFILES ||--o{ ACCOUNT_ROLES : receives
  PROFILES ||--o| USER_PREFERENCES : owns
  PROFILES ||--o{ SAVED_DEVICES : saves
  PROFILES ||--o{ REPAIR_JOBS : owns
  PROFILES ||--o| SUPPLIER_PROFILES : trades_as
  PROFILES ||--o{ SOURCING_REQUESTS : opens
  REPAIR_JOBS ||--o{ DEVICE_IDENTIFICATIONS : identifies
  DEVICE_IDENTIFICATIONS ||--o{ COMPATIBILITY_ASSESSMENTS : evaluates
  REPAIR_JOBS ||--o{ REPAIR_QUOTATIONS : estimates
  REPAIR_QUOTATIONS ||--o{ QUOTATION_LINE_ITEMS : contains
  SOURCING_REQUESTS ||--o{ SOURCING_PARTICIPANTS : shares_with
  SOURCING_REQUESTS ||--o{ SUPPLIER_OFFERS : receives
  SUPPLIER_PROFILES ||--o{ SOURCING_PARTICIPANTS : participates
  SUPPLIER_PROFILES o|--o{ SUPPLIER_OFFERS : submits
  CATALOGUE_REVISIONS ||--o| CATALOGUE_RELEASES : publishes
  CATALOGUE_RELEASES ||--o{ SAVED_DEVICES : anchors
  CATALOGUE_RELEASES ||--o{ COMPATIBILITY_ASSESSMENTS : anchors
  CATALOGUE_REVISIONS ||--o{ MANUFACTURERS : versions
  MANUFACTURERS ||--o{ DEVICE_FAMILIES : builds
  DEVICE_FAMILIES ||--o{ DEVICE_MODELS : includes
  DEVICE_MODELS ||--o{ DEVICE_ALIASES : resolves
  DEVICE_MODELS ||--o{ CONFIGURATION_FIELDS : defines
  CONFIGURATION_FIELDS ||--o{ CONFIGURATION_VALUES : allows
  DEVICE_MODELS ||--o{ DEVICE_VARIANTS : scopes
  DEVICE_VARIANTS ||--o{ VARIANT_CONDITIONS : requires
  CONFIGURATION_VALUES ||--o{ VARIANT_CONDITIONS : constrains
  MANUFACTURERS ||--o{ PARTS : identifies
  COMPONENTS ||--o{ PARTS : classifies
  PARTS ||--o{ COMPONENT_SPECIFICATIONS : specifies
  DEVICE_VARIANTS ||--o{ COMPATIBILITY_ASSERTIONS : scopes
  PARTS ||--o{ COMPATIBILITY_ASSERTIONS : supports
  COMPATIBILITY_ASSERTIONS ||--o{ ASSERTION_CITATIONS : cites
  EVIDENCE_SOURCES ||--o{ ASSERTION_CITATIONS : documents
```

[Access matrix](DATABASE_ACCESS_MATRIX.md) · [Migration sequence and hosted approval](DATABASE_MIGRATION_GUIDE.md) · [API contract](API_SPECIFICATION.md)


## Earlier local verification

- PostgreSQL 17.12 replayed all three files twice on empty databases with local Auth/role fixtures. Schema constraints matched. The rollback-only test suite covered anonymous, owner, cross-account and supplier access, revoked roles and shares, exact money, release eligibility, rights, immutability and withdrawal. The SQL result passed through the existing PartGraph evaluator. The local seed remained private. Supabase postgres-meta 0.96.1 produced identical public types on both final replays.
- Node passed 54 tests in the workspace, including 34 separately verified OEM fixture tests and four new catalogue adapter tests. The clean index export, with the private files and environment file absent, passed 20 tests, TypeScript, ESLint and the production build. Application dependencies and lockfile were preserved.
- Chromium passed 14 of 14 browser tests. WebKit passed 11 of 14. All three failures reproduced at the Phase 5A baseline: Chromium-only CDP, unsupported clipboard permission and mobile skip-link focus. No browser case was skipped in these runs.
- The build retained static routes and the same initial JS/CSS asset counts. Separate builds measured 195,436 to 195,494 gzip bytes in the workspace route and 190,554 to 190,604 on the product page. The browser bundle contained no database adapter, project key or known restricted fixture markers. These inventory numbers exclude HTML and other resources. Five alternating cold Chromium samples under 4× CPU throttling and 150 ms RTT had a median of 3,349 ms to the first result on the baseline and 3,059 ms on Phase 5B, with no remote requests or OCR downloads. The initial small sequential comparison was slower on Phase 5B. The paired result does not establish a speedup, and the 3-second target remains unproven.
- Docker and Podman were unavailable. Native PostgreSQL verifies SQL behavior with simulated claims. The local run could not verify signed Auth sessions or PostgREST permissions. Separate approval later authorized those checks on the dedicated hosted development project.
- The staged tree was checked for restricted material and credential signatures. Existing Git exclusions cover the locally updated data and pre-event records and the local report. No CI workflow or deployment hook was added.


## Hosted Phase 5B.2 verification · 29 November 2026

The authorized CLI push completed after the official Session Pooler preview matched the three reviewed versions. Authenticated MCP confirmed 20261128191441, 20261128191444 and 20261128191446 in hosted migration history for zfbetdpwvkszwslmcrgp. All 29 hosted app table names match the reviewed SQL and have RLS enabled. The hosted inventory contains 42 foreign keys, 149 constraints, 58 indexes and 38 policies. Anonymous table privileges are limited to catalogue release SELECT. Anon, authenticated and service_role lack private schema usage, publication function execution and postgres-created public table defaults. The 29 table counts were all zero. No seed, public release or restricted catalogue evidence was loaded.

Live anonymous probes returned the empty catalogue and denied private jobs, quotations and access to the catalogue authoring schema. Public RPC could not address the publication function. Hosted Auth settings responded and an invalid bearer was rejected. The project-pinned Auth and Data API run d49fb0cc-9b33-446c-9b57-16c7af323cbf passed all seven groups on 29 November 2026. It covered anonymous catalogue access, the read-only Auth Admin lookup, synthetic account sign-in and refresh, catalogue and publication boundaries, account isolation and denied escalation, supplier access and revocation, and refresh denial after logout. All five synthetic accounts were marked removed. Independent MCP queries found zero Auth users, identities, sessions, refresh tokens or rows in any of the 29 application tables. The three hosted migration versions were unchanged.


The masked runner was corrected and verified on Windows PowerShell 5.1 and Node.js 24.22.1 before the hosted run. It keeps the Auth Admin key in the local process and uses it only on the Auth Admin API. Application checks use the publishable key and real user tokens. The pooler TLS chain and hostname were verified using the project CA.

The database is ready for Phase 5C authentication integration. Public signup and confirmation email remain separate disposable-stack tests. Hosted publishing and any release of catalogue records remain subject to source approval. No cloud sync, application authentication flow or public deployment was started during Phase 5B.


### Completion regression checks

The completion run passed 54 Node tests, TypeScript, ESLint, the production build, and all 15 Chromium tests. The application retained its local-first workflow. The WebKit desktop dark audit timeout from Phase 5B.1 remains open. Credential and restricted-data signature checks passed on the feature history and staged tree. The production build scan found no configured project key, elevated key signature, or known restricted catalogue marker. The approved migration hashes, seed policy, exclusions and workflow files were unchanged.


## Phase 5B merge and Phase 5C handoff - 29 November 2026

[PR #1](https://github.com/SamuelNgabonziza/partlink-ai/pull/1) merged into main with standard merge commit d8c1205a418791bc6dfb3f085061f4f6128141ca. The merge preserves the previous main and the approved feature head d834011522d036bc432e9b9036768b33c1488950 as its two parents. The Phase 5B branch remains at the approved head.

Before merging, GitHub reported a clean merge and no blocking reviews or unresolved threads. The Supabase dashboard showed automatic production deployment off. The only GitHub check, Supabase Preview, completed as skipped because automatic preview branching is disabled. The branch scan found no credential or restricted-data signatures or tracked excluded paths. GitHub accepted the normal merge operation.

Local main was fast-forwarded to the verified remote merge. A post-merge MCP check confirmed hosted migration history still contains exactly 20261128191441, 20261128191444 and 20261128191446. The local feature/phase-5c-authentication branch was created from the merge commit. This work-log update records the handoff. Phase 5C implementation remains pending.
