# Phase 5D development work log

## 29 November 2026 · FRONTIER//26 pre-event development

Work began on `feature/phase-5d-cloud-sync` at `29d2336`, after the authentication merge on `main` at `f0a1712`. Codex assisted with implementation and local verification.

- Inspected guest storage, the five modules, the server session boundary and Phase 5B database privileges. The hosted development project had 29 application tables and zero published catalogue releases. Private training repairs need to retain their own catalogue context.
- Added the account workspace, typed sync API, durable owner-specific queue and proposed schema-only migration. A single conditional write saves each repair with its configuration, assessment, sourcing draft, replies and quotation. Stable record IDs and operation IDs support retries.
- Added selective import, manual save, automatic retry opt-in, version conflict resolution, cloud deletion and account switching. Original guest copies keep their local retention settings. Browser-local OCR continues to work independently.
- Replayed all four migrations twice on isolated PostgreSQL 17.12. Exercised RLS, version conflicts, idempotence, failed writes and tombstones. Generated public TypeScript types from the local schema.
- Verified a two-device repair journey against loopback Auth and Data API fixtures. WebKit exposed a focus restoration issue on dismissing the import dialog. The corrected dialog explicitly restores focus to its opener. Tested a second identity entering through a server-side recovery callback while a workspace was open in another tab.
- Measured a median 3,281 ms to first search candidate, up from 3,027 ms under the same throttling. Median transfer rose from 167,526 to 168,412 bytes. The three-second target remains open.

## 30 November 2026 · Handoff verification

Verified that the consent dialog displays the current automatic-retry setting and lets the user change it during import. The protected account route uses the ordinary user session and limits private responses to the requesting user. The guest route stays static. The browser tests use synthetic information on loopback. The database tests exercise genuine PostgreSQL constraints and policies with simulated session claims.

The read-only hosted recheck on 30 November stopped at MCP OAuth token refresh. Previous inspection and the two local database replays remain the evidence for the schema review. Hosted Phase 5D sync, public signup, email confirmation delivery, recovery delivery and signed-in application verification remain outstanding. A fresh account workspace requires a connection to verify identity. Already-open workspaces can queue changes during an interruption.

Local evidence, screenshots, benchmark samples and the handoff report are under `artifacts/phase5d/`. The repository excludes this directory. The proposed migration is `20261129144446_partlink_workspace_sync.sql`. GitHub handoff, hosted application of this migration and controlled hosted verification need separate approval.

The production build, TypeScript and ESLint passed. Node passed all 64 workspace tests and all 30 tests in a separate run of the tracked test files. Chromium passed all 27 browser tests. The full mobile WebKit run passed 26 and skipped one Chromium-only network-throttling test. The account-history accessibility scan reported zero violations for the tested rules in both browsers.

The branch scan checked added lines against credential signatures, local environment secret values and 17 identifiers extracted from the excluded catalogue fixture. It found zero matches or excluded paths. A read-only public Data API request to the target project returned HTTP 200 with a catalogue release count of zero.

See the [synchronization protocol](CLOUD_SYNCHRONISATION.md) and [data ownership and retention](DATA_OWNERSHIP.md).

## Phase 5D.1 migration review

**30 November 2026 · Ready for review before hosted application.** The pending migration now makes the RPC the only client write path. An owner can still list their workspace. A save must match the signed-in account and expected revision. The three applied migration files matched their pre-correction SHA-256 hashes.

| Review item | Evidence |
| --- | --- |
| SQL | [20261129144446_partlink_workspace_sync.sql](../supabase/migrations/20261129144446_partlink_workspace_sync.sql) |
| SHA-256 of the reviewed SQL, using LF line endings | `4ee85a36c9b8d82a7edd775069560e707cf5a547231d44eb87eff51df245a4a4` |
| Database authorization | PostgreSQL returned insufficient privilege for direct writes by the owner and direct updates by another account. Stale edits, stale deletions and mismatched retries returned the current revision. Failed writes preserved the aggregate. Exact retries preserved the result, including its timestamp. [SQL tests](../supabase/tests/phase5d.test.sql) |
| Concurrency | Two authenticated database sessions read revision 1. PostgreSQL reported the second backend blocked on the first. After commit, the second received a conflict with the winning payload. The stored revision was 2 and the winning operation ID persisted. [Two-session test](../scripts/test-workspace-concurrency.mjs) |
| Local replay | PostgreSQL 17.12 replayed all four migrations on two fresh databases and passed the Phase 5B and 5D suites on both. A separate cluster replayed all four as a non-superuser `postgres` role with permission to create roles and ordinary usage on the managed Auth schema. The Phase 5D security and concurrency tests passed there too. |
| Application | All 64 Node tests, TypeScript, ESLint and the production build passed. The two workspace Playwright tests passed in desktop Chromium and mobile WebKit using loopback Auth and Data API fixtures. Generated public TypeScript types matched the application types. |

Read-only inspection of `partlink-ai-dev` confirmed PostgreSQL 17.12, the three Phase 5B migration versions, and the absence of the proposed writer role and workspace table. The hosted migration role has ordinary usage on the Auth schema. The revised SQL resolves the session identity through pre-bound Auth functions and requires no changes to managed Auth grants.

The owner approved this exact checksum for conditional hosted application. The CLI dry run listed only the workspace migration and the subsequent push succeeded. Independent MCP inspection confirmed the four expected hosted versions and the intended access controls. See the [Phase 5D.1 GitHub handoff](PHASE_5D1_GITHUB_HANDOFF.md) for the hosted verification record.

## 1 December 2026 · Phase 5D.1 closeout

The 30 November hosted run completed the two-account Data API and desktop Chromium journeys, including a concurrent edit with one durable winner, an offline conflict, account isolation and cloud deletion. On 1 December, independent MCP reads matched every recorded migration statement to its local file and verified the deployed policies, grants and RPCs. A cleanup query for the two synthetic account IDs found zero Auth users, identities, sessions, refresh tokens, profiles or workspace records. The approved version was already present when closeout began. The [GitHub handoff](PHASE_5D1_GITHUB_HANDOFF.md) records the CLI evidence, test coverage and remaining release checks.
