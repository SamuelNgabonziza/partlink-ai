
# Phase 5B database migrations

| Order | Migration | Operation |
|---|---|---|
| 1 | `20261128191441_partlink_catalogue.sql` | Revoke project creator defaults, create the private normalized catalogue and publish-only projection, and enable explicit RLS and grants. |
| 2 | `20261128191444_partlink_accounts_and_repairs.sql` | Create Auth-linked identity, preferences, saved devices, jobs, identifications, assessments, quotations and line items. Establish owner-scoped RLS and column grants. |
| 3 | `20261128191446_partlink_sourcing.sql` | Create supplier profiles, requests, participants and offers. Enforce explicit sharing, role checks and provenance. |

The files expect the `postgres` migration role and existing Supabase `auth.users`, `auth.uid()`, `auth.jwt()`, `anon`, `authenticated` and `service_role`. They neither create Auth users nor modify managed schemas. Apply the files in order, with each file in its own transaction.

## Reproduce on a disposable Supabase stack

With CLI 3.4.0 and Docker or Podman available, run from the project root. Ensure the stack is isolated and confirm the local project ID or select a dedicated local stack before resetting. These commands use the CLI's local default.

```powershell
supabase start
supabase db reset --no-seed
supabase test db
supabase gen types typescript --schema public
```

The SQL suite creates temporary simulated identities and catalogue rows, then rolls back. `supabase/seed.sql` is a separate, optional development exercise. To use it, run both `SET LOCAL partlink.allow_synthetic_seed = 'on';` and the seed script in the same explicit transaction against a fresh local database. Seeding is disabled in project configuration. The sample has no user accounts, offers or inventory and cannot be published by the release function. Keep it out of any hosted operation.

### Native PostgreSQL fallback

The Phase 5B Windows verification used PostgreSQL 17.12 on `127.0.0.1:55432` with an Auth schema fixture. Install the following into the ignored artifacts directory when reproducing without Docker. Initialize a new dedicated cluster as PostgreSQL user `postgres` with SCRAM. Place its throwaway password in `artifacts/phase5b/runtime/pg-test-password` for the test runner and keep the server on loopback.

```powershell
npm.cmd install --prefix artifacts/phase5b/runtime --no-audit --no-fund --ignore-scripts `
  @embedded-postgres/windows-x64@17.12.0-beta.19 postgres@3.4.8 @supabase/postgres-meta@0.96.1
node scripts/test-database-local.mjs
```

The harness initializes two new databases, applies the four migrations, runs the Phase 5B and 5D SQL checks and a two-session workspace edit, then compares constraint inventories. The runner reports the disposable database names. Types in `src/database/database.generated.ts` were generated with Supabase postgres-meta 0.96.1 on both databases and matched. To reproduce, set `PG_META_DB_HOST=127.0.0.1`, `PG_META_DB_PORT=55432`, `PG_META_DB_USER=postgres`, `PG_META_DB_NAME` to a harness database, and `PG_META_DB_PASSWORD` from the throwaway password file. Set `PG_META_GENERATE_TYPES=typescript`, `PG_META_GENERATE_TYPES_INCLUDED_SCHEMAS=public`, and `PG_META_GENERATE_TYPES_DETECT_ONE_TO_ONE_RELATIONSHIPS=true`, then run `node artifacts/phase5b/runtime/node_modules/@supabase/postgres-meta/dist/server/server.js`. Treat generated types as schema types and enforce mutability through grants and the repository interfaces.

## Hosted approval checkpoint

After separate approval, recheck the project reference `zfbetdpwvkszwslmcrgp`, empty migration history, automatic deployment settings, existing public objects, and default grants. Run an explicit reviewed migration dry run against that reference, confirm only the three files above are pending, and apply them in the same order using the authorized migration role. Do not pass `--include-seed`. No catalogue release, Auth registration, role assignment, supplier profile, offer or other user data is part of the hosted migration.

For CLI 3.4.0, the planned commands after approval are:

~~~powershell
supabase db push --remote=zfbetdpwvkszwslmcrgp --dry-run
supabase db push --remote=zfbetdpwvkszwslmcrgp
~~~

The CLI must have an authorized, project-scoped management session. Stop after the dry run if any pending migration differs from the inventory. The push should record versions 20261128191441, 20261128191444 and 20261128191446 in migration history.

After application, compare the recorded migration versions and inspect the expected relations, grants and policies. Confirm the public release table is empty and browser-facing reads deny private data. If the dry run or the read-only baseline differs, stop before applying. Exercise real Auth sessions and PostgREST authorization before declaring readiness for application integration.

If a migration errors, stop and inspect its transaction and migration history before retrying. A rolled-back migration should be absent from history. Preserve any completed versions and ship a forward corrective migration if schema changes have already been applied. For a bad catalogue publication, retire the active release in a trusted transaction and publish a reviewed successor. Maintain the original revision and its evidence trail. Do not reset the hosted project or rewrite applied files.


## Full-stack authorization verification

Use a fresh test-only stack with email confirmation disabled, as in the local project configuration. Run the SQL suite as described above. Then set the following process-local variables and run the loopback HTTP test:

~~~powershell
$env:PARTLINK_SUPABASE_BIN = '<absolute path to the Supabase executable>'
$env:PARTLINK_LOCAL_API_KEY = '<publishable or legacy anon key reported by the local stack>'
node scripts/verify-supabase-local.mjs
~~~

The script calls only 127.0.0.1:54321, refuses redirects, uses the CLI's local default for fixture SQL, and requires an initially empty approved projection. It registers synthetic users, establishes real sessions, and checks authorization through the Data API. It writes results under the ignored artifacts/phase5b-verification directory. The synthetic accounts, private evidence and test release persist in the disposable test stack. Reset that stack locally before repeating. Use Mailpit with email confirmation enabled for a separate email-delivery and confirmation test.

For the hosted dry run, use the direct project reference on an IPv6-capable network or the dashboard's IPv4 Session Pooler via CLI 3.4.0. Keep the connection URL in an approved credential store and out of logs. Review the three pending versions and keep seed data excluded. A read-only MCP comparison can assess expected pending versions when a CLI connection is unavailable.

A separately approved hosted development test can verify login, session refresh and Data API isolation with synthetic Auth users provisioned through the Auth admin dashboard. Keep public signup and email delivery tests on a disposable stack with Mailpit. Run ordinary Data API requests with the publishable key and user tokens, scope test data to those users, and review cleanup by test account ID. Retain hosted migration history if this project is approved as the development target.


## Hosted development status

The three versions above are already applied to zfbetdpwvkszwslmcrgp. The approved IPv4 Session Pooler dry run matched the exact filenames, and authenticated MCP independently confirmed their recorded versions. Preserve the applied files and use a new forward migration for any later change.

Hosted Auth and Data API run d49fb0cc-9b33-446c-9b57-16c7af323cbf passed seven groups. Independent MCP verification confirmed all 29 application tables still have RLS and are empty after cleanup. The hosted catalogue contains no seed or source records. The future hosted runner entry point is scripts/run-auth-verification.ps1. The repository launcher accepts the official project CA and masks credential entry. This completed run requires no further credential entry. Public signup and confirmation-email delivery remain separate disposable-stack checks. See the [work log](PHASE_5B_WORK_LOG.md) and [access matrix](DATABASE_ACCESS_MATRIX.md).

## Hosted Phase 5D.1 migration

Supabase CLI 3.4.0 applied version `20261129144446` to `partlink-ai-dev` through its IPv4 Session Pooler after a dry run listed only the approved workspace migration. Independent MCP inspection confirmed all four migration versions and the new table, constraints, policies, trigger, grants and RPC permissions. Preserve all four applied files. Future schema changes require a forward migration. The [Phase 5D.1 handoff](PHASE_5D1_GITHUB_HANDOFF.md) records the approved digest and verification.
