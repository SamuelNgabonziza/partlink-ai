# Phase 5D.1 GitHub handoff

**Branch** `feature/phase-5d-cloud-sync` · **Base** `main` · **Development project** `partlink-ai-dev` (`zfbetdpwvkszwslmcrgp`)

The application already saved workspace records through `sync_workspace_record`. A signed-in owner also had direct write grants in the proposed migration, which allowed changes without checking the expected revision. The reviewed version gives clients owner-scoped reads and sends writes through a private function whose role is subject to RLS. The public RPC signature and response shape match the existing application. [Migration](../supabase/migrations/20261129144446_partlink_workspace_sync.sql) · [SQL regression tests](../supabase/tests/phase5d.test.sql) · [Two-session database test](../scripts/test-workspace-concurrency.mjs)

## Hosted migration evidence

| Check | Result |
| --- | --- |
| Approved file | `20261129144446_partlink_workspace_sync.sql` |
| SHA-256 of applied file | `4ee85a36c9b8d82a7edd775069560e707cf5a547231d44eb87eff51df245a4a4` |
| Before application | Three recorded Phase 5B versions. The three files matched their historical LF checksums and their Git contents. The workspace table, writer role and functions were absent. Auth users, profiles and catalogue releases each counted zero. The approved SQL installs schema objects and performs no backfill. |
| CLI | Version 3.4.0 used the project-specific IPv4 Session Pooler with certificate verification. The successful dry run listed exactly the approved filename. The subsequent push exited successfully with seed and vault updates excluded. |
| Independent history and schema check | MCP returned versions `20261128191441`, `20261128191444`, `20261128191446` and `20261129144446`. The table has the expected primary and foreign keys, checks, active-record index, timestamp trigger and two owner policies. Post-apply counts for workspace rows, accounts, profiles and releases were zero. |
| Independent permissions check | Authenticated clients have table SELECT and public RPC EXECUTE. Neither client role has table writes or membership in the writer role. The private function has an empty search path and row security enabled. Its non-login owner has only the specified write columns. The anonymous Data API read returned HTTP 401 with SQLSTATE `42501`. |

Supabase's security advisor also lists two execute-grant warnings for the existing `public.rls_auto_enable()` function and informational entries for the private catalogue. These objects predate this migration. [Anonymous execute advisory](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) · [Authenticated execute advisory](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)

## Verification

Local PostgreSQL 17.12 verified a genuine row lock between two separate sessions, a single accepted revision, exact replay and a conflict containing the durable winner. The application passed its 64 Node tests, production build, type checks and loopback browser checks. [Local verification record](PHASE_5D_WORK_LOG.md#phase-5d1-migration-review)

### Hosted two-account run, 30 November 2026

Run `cfc16df6-dfb7-4679-a4cb-aa6c8cbb105a` used two confirmed synthetic accounts on the development project. The runner used the Auth Admin key for fixture provisioning and cleanup. All workspace operations used the publishable key and ordinary signed-in sessions. [Hosted verifier](../scripts/verify-workspace-hosted.mjs) · [Browser journey](../tests/browser/sync.spec.ts)

| Check | Observed result |
| --- | --- |
| Concurrent edits and retries | Two sessions for account A submitted different edits against revision 1. One saved revision 2. The other received a conflict containing the same record. A subsequent read returned the winner's operation ID and payload. Exact retries of create, update and delete returned their original results. A stale create after deletion conflicted with the revision-3 tombstone. |
| Account isolation | While A's record existed, B's query for the same key returned an empty result. B could then create its own record under that key. B's RPC targeting A and direct table updates by either account returned `42501`. Anonymous reads and RPC calls were denied. |
| Hosted browser journey | Desktop Chromium ran the loopback app against hosted Auth and the Data API. The owner selected two guest records for import, reopened the repair from a second browser context and resolved an offline edit after HTTP 409. Switching to B hid A's repair and pending change. After A signed back in, the retry and subsequent cloud deletion were visible on the second device. The guest copy survived. |

### Independent closeout, 1 December 2026

The project URL, all four history entries and the deployed workspace permissions were rechecked through Supabase MCP. In migration order, all 47, 37, 26 and 25 stored SQL statements matched their local files after accounting for line endings and statement separators. The three earlier files also matched their historical LF hashes and the pre-5D Git baseline. The four local versions therefore have zero outstanding hosted migrations. The original Session Pooler pre-apply dry run and successful apply are recorded in `artifacts/phase5d-verification/hosted-migration-status.txt`. A repeat CLI preview required a database password. No second apply was issued.

The runner recorded deletion of both reserved account IDs. Independent hosted queries for those IDs returned **zero** Auth users, identities, sessions, refresh tokens, profiles and workspace records. A separate count found zero catalogue releases. A fresh anonymous Data API read returned HTTP 401 with SQLSTATE `42501`. The local evidence folder `artifacts/phase5d-verification/cfc16df6-dfb7-4679-a4cb-aa6c8cbb105a/` contains the run summary and Chromium request counts and screenshots. Raw artifacts stay out of Git.

The closeout reran all 64 Node tests, TypeScript, ESLint and the production build. Both workspace Playwright tests passed in desktop Chromium and mobile WebKit using loopback Auth and Data API fixtures. The hosted browser run covered desktop Chromium. Public signup, confirmation email and recovery email delivery remain separate Auth release checks. The three-second throttled lookup target remains open.

## GitHub handoff

Suggested pull request title is **Enforce revision-checked writes for the private workspace**. Review the approved migration, its ownership and revision checks, and the local and hosted verification helpers. The branch is local. A GitHub push, pull request, merge, public deployment or Phase 5E requires separate approval.
