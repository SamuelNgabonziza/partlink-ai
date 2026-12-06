# Release pull request draft

**Title** Release PartLink AI FRONTIER//26 Phase 9G

**Base** `main`

**Compare** `feature/phase-9g-integrated-evaluation`

## Summary

- Release the assistant-led repair workflow, private catalogue review, evidence-based fit checks, supplier collaboration, quotations and History.
- Preserve Nunito, account isolation and the local guidance default.
- Register Genkit contracts with JSON Schema and validate application data with patched Zod 4. Keep Genkit telemetry initialization and reflection disabled.

## Evidence

- Hosted Google sign-in was confirmed by the owner. Production cloud save, fresh History readback, quote reopening and test record cleanup were independently verified.
- The inherited Zod and Jaeger advisories remain in the dependency tree. The evaluation documents how their paths are isolated and the controls to retain.
- Production build, TypeScript, lint, 99 unit tests, and four targeted Chromium scenarios passed. The dashboard and Nunito scenario ran on a fresh server after the rate-limit scenario used the shared loopback quota.
- The candidate’s slower constrained mobile dashboard change was rolled back. The earlier implementation still exceeds the three-second readiness target.

[Release evaluation](PHASE_9G_RELEASE_EVALUATION.md) · [Development log](FRONTIER_26_WORK_LOG.md) · [Pre-event baseline](PRE_EVENT_BASELINE.md)

## Release gate

Keep this draft local until the owner authorizes the GitHub handoff and any preview deployment it may trigger. Merge and production deployment require separate final approval.
