# Supabase development

This directory was initialized with Supabase CLI 3.4.0. The local configuration requires explicit Data API grants and leaves seeding disabled.

Use `npx supabase@3.4.0 migration new <name>` for subsequent migrations. Review the generated SQL and test it on the isolated local stack. Hosted migration application requires separate approval. See the [Phase 5B plan](../docs/PHASE_5B_DATABASE_PLAN.md).

Project connection settings belong in the ignored root `.env.local`. Use the project URL and publishable key. Keep database passwords, access tokens and elevated keys in approved credential storage.


## Phase 5B foundations

The migrations now implement normalized revisioned catalogue authoring, approved public releases, owner-scoped accounts and repairs, and explicitly shared sourcing data. A labelled synthetic seed is available for local development by deliberate opt-in. Follow the [migration guide](../docs/DATABASE_MIGRATION_GUIDE.md) for isolated initialization, tests, generation and the hosted approval checkpoint. The [access matrix](../docs/DATABASE_ACCESS_MATRIX.md) documents every application relation.
