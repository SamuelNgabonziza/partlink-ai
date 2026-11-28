# Phase 5B database implementation plan

The first increment is a versioned catalogue backed by PostgreSQL. PartGraph remains a pure TypeScript evaluator of immutable snapshots. The existing synthetic snapshot, typed lookup and browser-local repair workflow remain available while the database adapter is developed. Keep the restricted OEM fixture and associated evidence on the local machine until the owner verifies redistribution rights.

## 1. Verify the development boundary

Confirm the exact project reference and Free plan in the dashboard. Verify the Data API is enabled, default grants to new tables are disabled, and automatic RLS is enabled. Use a project-scoped MCP connection with the database tool group and write mode. Verify identity and inventory using read-only metadata queries for schemas, tables, privileges, policies and migration history. Verify write permission from the scoped authorization grant or PostgreSQL privilege metadata. Perform the first actual write against the isolated local stack.

Keep automatic Supabase production deployment and preview branch provisioning disabled. Confirm this in Supabase GitHub integration settings and inspect repository workflows for remote migration commands. Start with local checks or a pull request workflow that uses an ephemeral local database, read-only repository permissions and no hosted credentials. A later remote apply requires reviewed migration files, a verified destination, and an explicitly approved manual operation.

## 2. Design catalogue revisions

Break migrations into logical units. Use CLI-generated migration timestamps and validate the sequence on a clean local stack. Record the schema version, catalogue revision, predecessor, review metadata and publication time. Enforce scoped unique keys and foreign keys for manufacturer, family, model, component, original part identifier, evidence, variant and assertion. Preserve original IDs and separate normalized lookup keys. Enforce same-revision references, valid variant predicates and compatibility effects. Use calendar dates for evidence review windows and UTC timestamps for audit events.

Keep editable records and review events in an unexposed schema. Publish through a transaction that validates the complete snapshot and materializes only an approved public projection. Include the revision, explicit fit scope, reviewed source locator and decision basis. Keep withdrawals and corrections auditable. Test that withholding contradictory evidence cannot turn an uncertain result into a positive verdict. Seed synthetic fixtures only, with explicit labels and separate audience boundaries.

## 3. Enforce grants and RLS

Treat schema exposure, grants and RLS as distinct controls. Enable RLS explicitly with the migration for each exposed table. Grant anonymous and authenticated users only the intended read access to the reviewed projection. Keep editing and publishing privileges in separate reviewer/publisher roles backed by trusted identity data. Prefer invoker permissions for API functions and views. Keep privileged maintenance paths outside exposed schemas.

### Account and repair workflow design

Phase 5B can implement catalogue and account foundations in separate local migrations. Keep hosted job sync and supplier workflows behind ownership, consent and data-retention decisions. The existing local workflow remains usable without sign-in.

| Entity | Ownership and intended access |
|---|---|
| Auth and profiles | Supabase Auth owns identities. An account profile references the Auth user ID. A user can read and edit their own permitted profile fields. Consumer, technician and supplier capabilities use trusted role assignments. Multiple roles can belong to one account. Profile edits cannot grant roles. |
| User preferences | One record per owner with supported currency and component defaults. Owner reads and writes only. Existing browser settings remain the default until the user opts into syncing. |
| Repair jobs | Owner-scoped draft with explicit model, part, configuration and catalogue revision references. Child rows inherit the job boundary through a parent relationship. A technician can see a consumer job only through an explicit, authorized assignment. |
| Sourcing requests | Owned by the requesting account and linked to a job where applicable. Suppliers see only requests explicitly shared with them. Share the minimum fit and fulfillment details. |
| Supplier offers | Each offer belongs to its submitting supplier and a visible request. Request owners can read offers for their own requests. Other suppliers cannot see competing offers. Expiry, condition, currency and provenance remain explicit. |
| Repair quotations | Owner-scoped and linked to a job. Sharing a quotation requires an explicit recipient rule. Store amounts as integer minor units with currency and keep the computed estimate separate from supplier stock and compatibility claims. |

For private rows, use RLS predicates tied to the authenticated identity and verified ownership or assignment. Declare operation-specific grants and both visibility and write checks. Prevent ownership reassignment and role changes through client updates. Index foreign keys and ownership or membership predicates used by RLS. Keep authenticated database reads outside shared Next.js caches, and use verified Supabase Auth session identity for server-side actions. Require new migrations to pass tests that two distinct accounts cannot read, create against, or modify each other's jobs, preferences, requests, offers or quotations. Include tests that profile updates cannot elevate roles and that offer visibility requires a request relationship.

## 4. Integrate at the existing adapter boundary

Generate TypeScript types from the local schema after migration validation. Add a server-only catalogue adapter that returns the existing validated snapshot contract. Preserve immutable revision identity when caching the public data. Keep credentials and private queries out of browser bundles and shared caches. A publishable key has only the access granted by the Data API and RLS. Preserve offline typed search, label handling and device-local jobs. Make any later local-history import opt-in, idempotent and independently authorized.

## 5. Prove readiness before applying remotely

- Rebuild the database from an empty local instance and verify migration order and generated types.
- Exercise anonymous, authenticated, editor and publisher paths. Check allowed reads, denied writes, unpublished evidence isolation, cross-tenant denial where applicable, and unauthorized publication.
- Compare all six compatibility verdicts with the existing engine on synthetic inputs. Test ambiguous, conflicting, withdrawn and expired evidence and stale saved revisions.
- Measure lookups with representative data and inspect query plans for identifier and revision filters. Add indexes where the predicates and plans justify them.
- Run Node and browser regressions. Verify bundle contents and the lack of private catalogue, ACL material and elevated keys.
- Review migration diffs, recovery procedure and development target with the owner before any remote apply. Use a forward corrective migration for published changes and retain auditable revision history.

[Supabase MCP](https://supabase.com/docs/guides/ai-tools/mcp) · [Database migrations](https://supabase.com/docs/guides/deployment/database-migrations) · [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Next.js data security](https://nextjs.org/docs/app/guides/data-security)
