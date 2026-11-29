# Phase 5C development work log

## 29 November 2026

Phase 5C started from `9c1b58c` on `feature/phase-5c-authentication`, following the Phase 5B merge at `d8c1205`. Codex assisted with implementation, review and verification. The approved PartLink brand tokens and Phase 4 design system provided the visual baseline after the existing Figma file hit its Starter MCP call limit.

- Implemented server-managed Supabase password authentication, PKCE and token-hash callbacks, confirmation, resend, recovery, protected profile onboarding and sign-out.
- Account-type preferences are presentation metadata. Supplier access continues to require an operator-assigned role, a supplier record and request participation under the Phase 5B policies.
- Compared live column grants and account policies against committed SQL. The hosted migration history still lists the same three Phase 5B versions. The team performed read-only hosted checks.
- Kept the workspace browseable while signed out. No local history, files, OCR input or repair records are sent during sign-in or onboarding.
- The initial browser run detected a cookie-name collision. The Supabase cookie name is now provided separately from the options reused for app-owned markers.
- Hosted email delivery and redirect setup are described in the [authentication guide](AUTHENTICATION.md). Generated reports and screenshots are stored under the existing excluded `artifacts/phase5c/` directory.

## Verification results

Production build, TypeScript, ESLint and 57 Node tests passed. The existing SQL security suite passed on two fresh isolated PostgreSQL 17.12 databases. The full Chromium suite passed 23 checks. The final eight targeted Auth checks passed in Chromium and mobile WebKit against a loopback Auth/Data API stub. The established WebKit desktop and mobile dark-mode audits passed in the full run. The network-throttling test is Chromium-only because it uses CDP.

The final Auth suite covers scopes and protected routes, invalid credentials and network errors, registration and confirmation, recovery and reset, session renewal and expiry, logout, profile editing, supplier provisioning boundaries, keyboard activation and responsive appearance. Fixes included deferring account form input until hydration and checking the emitted cookie header across browsers.

The hosted settings read and anonymous Data API checks passed. The catalogue endpoint returned 200 and the three private account endpoints returned 401. Live public signup, confirmation and recovery delivery still require approved redirect configuration and an eligible test inbox.

The 4× CPU and 1.6 Mbps direct-entry benchmark recorded median search readiness of 1,913 ms before and 2,357 ms after, with median first candidate at 2,637 ms before and 3,019 ms after. The small run transferred 62 additional bytes and made zero OCR requests in both builds. The three-second target remains open.

Phase 5D planning can use the existing verified identity and profile contracts. Live email verification and explicit consent and ownership rules are prerequisites for an actual synchronization rollout.

## Phase 5C.1 · 29 November 2026

The project already had `http://localhost:3000` as its Site URL. With explicit approval, added `http://localhost:3000/auth/callback` as the only allowed redirect and confirmed it persisted after a reload. The ignored local environment uses the same origin. Email confirmation, the default templates and the built-in SMTP service remain in use.

No eligible inbox was available. Live signup, confirmation, recovery delivery and signed-in application testing are pending. No messages or synthetic hosted accounts were created. Hosted read-only verification confirmed the project and migration versions, the account grants and owner policies, and anonymous denial on private account endpoints. The localhost smoke check verified a missing-code callback and signed-out protection under no-store headers.

The production build, TypeScript, ESLint and 57 Node tests passed. The full loopback suite passed 23 Chromium checks and 22 WebKit checks. WebKit skipped the CDP-only throttling test. Fresh technician and supplier onboarding cases passed in both browsers, and supplier selection did not provision sourcing access. Desktop and mobile checks covered light, dark and system appearance, keyboard navigation, zero automated sign-in accessibility violations and no OCR requests during ordinary typed lookup or Auth screen visits.

The benchmark measured median first candidate at 2,637 ms before Phase 5C, 3,019 ms in Phase 5C and 3,027 ms in the Phase 5C.1 repeat. The repeat ranged from 2,732 to 4,907 ms. Guest routes remain static, the session proxy is scoped to protected routes, and the three-second target remains open. No startup code changed.

The feature delta passed credential and restricted-path scans. The proposed draft PR targets main and awaits push approval. Live email testing and explicit consent and ownership rules remain gates to a Phase 5D rollout. The local evidence is under `artifacts/phase5c-verification/`.

## Phase 5C merge and handoff · 29 November 2026

[PR #2](https://github.com/SamuelNgabonziza/partlink-ai/pull/2) was marked ready for review and merged into `main` as `f0a171277e4fb62be206a57c9715b9b688958485`. The merge commit preserves the approved Phase 5C head `c8945895972ab53761c187cc969f84459a9da705` as its second parent. GitHub showed no conflicts or blocking reviews. The Supabase Preview check was skipped because the source branch had no preview database.

The feature diff preserved the credential and restricted-data exclusions. Automatic Supabase production deployment was off at the merge, and hosted migration history remained `20261128191441`, `20261128191444`, and `20261128191446` after it.

Local `main` was fast-forwarded to the merge commit. The local `feature/phase-5d-cloud-sync` branch was created from that commit. This entry records the handoff.

Live signup, email confirmation and delivery, password recovery delivery, and signed-in verification against hosted Supabase remain release requirements. No eligible test inbox was available. Additional email infrastructure is deferred and the existing email confirmation requirement remains in place.
