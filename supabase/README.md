# Supabase development

This directory was initialized with Supabase CLI 3.4.0. The migration directory is empty. The local configuration requires explicit Data API grants and has seeding disabled until synthetic seed data is reviewed.

Use `npx supabase@3.4.0 migration new <name>` when the implementation phase begins. Review the generated SQL and test it on the isolated local stack. Hosted migration application requires separate approval. See the [Phase 5B plan](../docs/PHASE_5B_DATABASE_PLAN.md).

Project connection settings belong in the ignored root `.env.local`. Use the project URL and publishable key. Keep database passwords, access tokens and elevated keys in approved credential storage.
