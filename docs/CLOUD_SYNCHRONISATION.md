# Account workspace synchronization

The guest workspace at `/` works independently of Supabase. A signed-in user opens **Open account workspace** from their account page to work on private records. Entering this workspace reads the first page of account records. It does not scan or import guest history.

## Save and import

- **Save repair to account** saves the identified device and its configuration, assessment state, sourcing draft, recorded replies and quotation together. An incomplete quotation stays editable. A completed quotation retains its currency and integer minor-unit amounts. UGX uses whole shillings.
- **Save device to account** bookmarks a model. A saved repair also retains its configuration. Account defaults store the preferred currency, category and device-history choice.
- **Sync settings → Review local records** opens a selection dialog. The account and available guest records are visible before import. No records are preselected. Escape and **Continue later** dismiss the dialog. Only selected records enter the account queue.
- Automatic retry is a per-account, per-browser choice. It resumes authorized pending work when the account workspace opens or reconnects. Automatic device history additionally requires the account's device-history preference. Changing either setting does not import guest history.
- **Delete cloud record** removes the record's content across devices. A payload-free revision marker prevents a stale device from recreating it. **Discard local changes** removes unsent changes for that record on this browser. Guest originals remain available until their owner uses guest history controls.

## Write and recovery protocol

A durable local-storage entry holds the operation UUID, record kind, record key, expected revision and validated payload. An explicit save writes this entry before contacting the server. A storage failure disables saving or reports the failure. Each request carries the expected account ID. The server compares it with the session user and uses that user's publishable-key client. Mutations require a same-origin JSON request.

The repository submits one Postgres RPC per record change. A new record starts at revision 1. An update or deletion matches the account, record key and expected revision in one statement. Retrying the same operation and payload after a lost acknowledgement returns the accepted revision. If another edit has since landed, the user receives a conflict. A job, its quote lines, and its draft sourcing responses share one transaction and revision.

The UI keeps pending edits on this browser until acknowledgement or explicit discard. A conflict stops subsequent edits to the affected record. **Use cloud version** drops the local change chain. **Replace with my changes** retries the last local payload against the displayed remote revision. Another concurrent change produces another conflict. One-time saves work with automatic retry turned off. **Retry pending changes** resumes eligible operations.

Closing the page aborts active requests where possible. A request already accepted can still commit. On an account change the old workspace hides its records, cancels requests and suspends that account's queue. Reopening requires a verified online session. The original account can then recover its pending work. An open page can queue saves during a network outage. Previously unopened repair stages and fresh private navigation may need a connection.

## Database decision

Each row in `public.workspace_records` represents one owner's repair, model bookmark or defaults. The primary key is `(owner_id, kind, record_id)`. A partial index supports the paginated active-record query. Reads load 24 records per page. Each aggregate uses versioned JSON with a 32 KB database bound. The shared contract selects known fields and the server computes assessment references, verdicts and quotation totals using the existing training catalogue and deterministic evaluator.

The normalized Phase 5B catalogue and collaborative sourcing paths have different publication and participation rules. A saved device there requires a published catalogue release. The hosted project had zero releases at inspection. The normalized assessment path reserves authoritative writes for a trusted evaluator. Private workspace snapshots preserve current synthetic jobs without creating catalogue releases, supplier accounts, stock claims or shared offers. User-editable snapshots have no authority over those tables.

Authenticated clients can read their own rows and execute `public.sync_workspace_record`. PostgreSQL rejects direct inserts, updates and deletes, including those attempted by the record owner. The public RPC keeps its named arguments, JSON response and invoker permissions. Its SQL body binds the private implementation when the migration runs.

The private write function runs as `partlink_workspace_writer`, a non-login role with read access and column grants for inserting and updating snapshots. The migration role owns the table. RLS therefore applies to the writer, and both the RPC and the row policies check the permanent account from the session. The private functions use an empty search path. This design lets PostgreSQL enforce the expected revision while the application continues to use its ordinary signed-in session. See the [workspace migration](../supabase/migrations/20261129144446_partlink_workspace_sync.sql).

## Release sequence

The approved migration is recorded on the hosted development project. See the [Phase 5D.1 handoff](PHASE_5D1_GITHUB_HANDOFF.md) for the dry run, permissions and verification results. A public release requires separate approval and completion of the outstanding Auth release checks. If integration must be paused, withdraw the account workspace entry point and retain its records for recovery. A destructive rollback requires a separate data-retention decision.

See [Supabase database functions](https://supabase.com/docs/guides/database/functions), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Next.js data security](https://nextjs.org/docs/app/guides/data-security).
