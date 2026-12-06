# Phase 9G release evaluation · 5–6 December 2026

## Scope

The candidate starts at the Phase 9F typography verification commit `88f6f4cea08c0d3bf6f838f688dcb6fb4cdc8faf`, which includes `84b8952197fa44658084e4658c62929845195aeb`. The December 1 tag remains at `afea1872c2f134ac297f9b26f17fe1417d246cf4`. The candidate stays on a local branch. Production and the six database migrations were left in place.

## Dependency review

The initial npm audit reported six high and 59 moderate runtime package entries and four additional high development package entries. Package entries include inherited findings. The high entries resolve to two unique advisories. Genkit 1.44.0 and the CLI 1.46.0 were the registry's latest stable versions during this run. The registry's proposed high-severity fixes require downgrades to different Genkit or CLI versions. Those changes do not provide a verified compatible SDK upgrade. The existing CLI remains a development dependency and its reflection and exports are disabled in the application.

| Finding | Path and local reachability |
| --- | --- |
| [Zod resource exhaustion](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) | `genkit → @genkit-ai/core → zod 3.25.76` plus nested CLI and UI tool copies. The request boundary uses top-level Zod 4.6.7 and bounds the request body and collections before Genkit. The Genkit Zod 3 holder is `unknown()`. Genkit receives annotated JSON Schema and application tools separately validate the input and output in Zod 4. The supported nested range is Zod 3. |
| [Jaeger propagator denial of service](https://github.com/advisories/GHSA-45rx-2jwx-cxfr) | `genkit → @genkit-ai/core → @opentelemetry/sdk-node → @opentelemetry/sdk-trace-node → @opentelemetry/propagator-jaeger 1.25.1`. The advisory requires the vulnerable propagator to be active. PartLink has no Jaeger registration and disables Genkit telemetry initialization. Version 2.9.0 is outside the dependency range. |
| [OpenTelemetry baggage allocation](https://github.com/advisories/GHSA-8988-4f7v-96qf) | Multiple Genkit telemetry dependencies pin OpenTelemetry Core 1.x. PartLink suppresses Genkit spans and does not extract baggage in its route. Verify the deployment host's global propagators and inbound telemetry header handling before approval, since those run outside PartLink's Genkit guard. |
| [SQL span attribute disclosure](https://github.com/advisories/GHSA-qqmp-wf37-98f9) | Distributed through Genkit's Google Cloud auto-instrumentation as the Tedious driver instrumentation. PartLink's application uses Supabase HTTPS, with no Tedious client or auto-instrumentation registration. |
| [UUID output bounds](https://github.com/advisories/GHSA-w5hq-g745-h8pq) | Distributed under Genkit or inherited packages. PartLink uses Node's `crypto.randomUUID` and supplies neither an output buffer nor model plugins. The affected generation path is absent from the assistant boundary. |
| [glob matching](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [glob CLI](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g), [minimatch resource use](https://github.com/advisories/GHSA-g3hv-75wg-m249), [minimatch matching](https://github.com/advisories/GHSA-c859-jr93-m5j4), [development minimatch](https://github.com/advisories/GHSA-3924-r96c-gp9w) | Runtime copies are inherited through tools under the Genkit Google Cloud dependency graph. PartLink does not send repair inputs to CLI commands or file globs. The compatible top-level development copy was upgraded from 11.0.9 to 11.0.10 within its current parent ranges. The runtime glob and minimatch ranges do not reach the fully patched majors. |

After the compatible development patch, the runtime and full audits both reported nine unique advisories, including the same two high-severity advisories. The original package-entry counts were unchanged because npm rolls findings up through affected parents. Neither audit reported critical findings. The local raw audit output is under `artifacts/phase9g/`.

The audit does not establish exploitability by itself. The locally reviewed assistant boundary is same-origin, uses verified identity for account data, bounds body size and results, sets an execution deadline, and applies per-instance request limits. That limiter does not establish a shared deployment-wide quota. Before production, confirm the intended Vercel runtime configuration cannot activate the inherited propagators or expose the Developer UI, and resolve or explicitly review the residual transitive dependency risks. No exploit reproduction was run.

The read-only Vercel connector denied access to project environment metadata. Hosted telemetry and provider settings therefore could not be verified from the control plane. Production homepage, About, sitemap, robots and Search Console verification returned HTTP 200. A clean Chromium session visiting the existing protected workspace ended on sign-in. The initial workspace response included `noindex, nofollow`.

## Hosted integration

The founder ran the existing masked Session Pooler verifier against the approved project and provided its output. It verified all six migrations and the reviewed reverse-sourcing checksum, RLS, restricted function grants, empty search paths, write guards and offer indexes. Three rollback-only identities passed invitation delivery, revision, consent, catalogue and offer isolation, withdrawal, revocation and mismatch rejection. Hosted readback exercised app logic for a synthetic accepted quote of UGX 175,000 and a fictional real-component-path result of UGX 74,500 in History. Workspace synchronization passed. The independent cleanup check reported zero remaining fixture users, sessions, imports, requests, invitations, offers or workspace rows. The identities were SQL test fixtures without login passwords or tokens.

A separate read-only check of hosted Auth settings returned HTTP 200 with Google and email enabled. The anonymous Data API returned HTTP 401 with SQLSTATE `42501` for catalogue imports, sourcing requests, participants, offers and workspace records. The Playwright OAuth case uses a loopback authorization callback and validates PKCE. Live Google Sign-In and the fresh hosted browser Auth and sync run remain pending. The hosted browser run is deferred until the operator resolves the Auth Admin credential rotation.

## Provider status

The local Gemini key is present in ignored environment configuration, and the provider opt-in is unset. The verification used deterministic Local guidance. Controlled transports tested the Gemini adapter's restrictions, validation, timeout and failure paths. Those tests exercise simulated replies. No live Gemini inference or billing changes were made.

## Connected repair and synthetic evaluations

One Chromium journey starts with a technician's touchpad symptom, confirms the Arcfield A14, finds a reviewed private catalogue candidate, and checks a synthetic alternative. The question asks for the connector. The answer produces a documented mismatch for AX-T14-202 and prevents a sourcing draft for that part. The assistant presents AX-T14-201, confirms its documented fit and hands the selection and observed connector to PartRadar. Two suppliers exercise invite-only access, private catalogue search, field consent, offer revision and withdrawal. The technician compares the replies, ranks an explicitly preferred eligible supplier first, then verifies that withdrawal removes its priority. The accepted quote transfers UGX 85,000 per part and UGX 5,000 delivery to RepairIQ and reopens UGX 175,000 in History. Revoked and unauthorized accounts lose access. The assistant reads the accepted offer back and calculates the same cost. All accounts, parts and prices in this browser journey are controlled fixtures.

| Evaluation | Result |
| --- | --- |
| PartVision | Expected model and part sets on 10/10 generated labels. In this sample set, the direct extracted-model sets also scored 10/10. No external network request or upload occurred. This set does not establish a recognition improvement or field accuracy. |
| CatalogAI | 36/36 extracted fields across four lists, 7/8 retrieval or abstention decisions, 6/6 duplicate and conflict classifications. |
| PartGraph | 12/12 decisions for both the previous and current engines, 12/12 expected sets of documented alternatives, zero unsafe recommendations in the held-out cases. The adversarial conflict excluded an explicitly opposed alternative that the previous rule exposed. |
| Clarification | Asking for the revision first reduced two candidates to one for the tested revision B case. Five other observations were still needed for a confirmed fit. |
| Reverse sourcing | Both eligible offers ranked above all eight blocked offers in the synthetic ranking set. Reviewed fit ranked ahead of a cheaper unverified reply. |
| PartAdapt | 5/10 cold, 7/10 with previous exact-group corrections and 9/10 with explicitly confirmed adaptive feedback. The tests retain insufficient-evidence and mismatch decisions. |
| Genkit | 8/8 intended task selections and 8/8 structured outputs. Boundary tests cover unauthenticated and cross-account access, request limits, a timeout, malformed provider output and private content exclusion. |

These are synthetic engineering fixtures. No authorized publishable catalogue slice or commercial supplier participation was established for the evaluation.

## Browser and accessibility evidence

The production build, lint, typecheck and 99 unit tests passed. The full Chromium run passed 44 of 46 scenarios. Two scenarios shared account state with earlier tests. The final run passed all nine targeted scenarios after giving onboarding and the connected sourcing path independent fixture identities. Those nine include both previously failing cases and the earlier tests whose stored state exposed the coupling. The 46 distinct scenarios passed across the full run and corrected rerun.

Computed Nunito, loaded font status and horizontal reflow passed at 390, 768 and 1440 px in both themes on the checked public, account and repair views. Chromium verified glyphs from the bundled Nunito font for the dashboard heading and assistant output. Browser checks covered keyboard operation, focus restoration, automated axe rules, the reduced-motion homepage, interrupted stage loading and OCR recovery. The guest workspace reflow checks also cover 320 and 1920 px. Physical-device, screen-reader and exhaustive cross-browser testing remain outside the verified scope. Updated screenshots are under `artifacts/phase9g/screens/` and `artifacts/phase9g/connected-screens/`.

## Performance and reliability

The loopback production build returned deterministic assistant results for 20 measured requests after one warm-up, with a 9.8 ms median and 23.7 ms p95. The measurement alternated identification and catalogue discovery using a synthetic fixture. The Next server working set at the end was about 170 MiB. The traced files referenced by the assistant total about 10.1 MiB before compression. The browser build emitted 54 JavaScript chunks totalling 413,745 gzip bytes summed per chunk.

At 360 × 800 with a cold cache, 1.6 Mbps download, 150 ms latency and 4× CPU slowdown, three dashboard samples had a median first contentful paint of 1.05 s, Search ready at 4.88 s, and the first candidate visible at 6.38 s. The median search interaction took 0.97 s after readiness. Median transfer was 219 KiB and JavaScript heap was about 5.75 MiB at candidate display. The constrained browser regression also completed with OCR downloads blocked. The original three-second readiness target remains unmet.

In the local workspace sync journey, the page recorded three successful reads, four successful writes and one revision conflict, with 5,436 response bytes and no OCR requests. The test also checked recovery after a blocked write, ownership isolation and exact retries. The isolated PostgreSQL sourcing scenarios exercised authorization and History using the actual migration code. Local simulation and endpoint timings do not establish hosted latency.

## Release recommendation

Hold production deployment. Rotate the disclosed Supabase Auth Admin credential and complete a fresh hosted email sign-in and cross-context workspace run with cleanup. Verify live Google sign-in separately. Obtain authorized deployment metadata for telemetry and review the two remaining high-severity advisory paths in the intended runtime. The measured mobile readiness also remains above target. The submission draft is ready for team details, judge-access confirmation and the owner's approval. No deployment or entry was submitted.

## Final clearance follow-up · 6 December 2026

The application uses a Supabase publishable key and verified sessions. Its runtime has no dependency on the disclosed Auth Admin verification secret. The operator can match the exact secret against the relevant Supabase dashboard row with two masked prompts, then verify denial after revoking that row. The helper performs a read-only Auth Admin request over HTTPS to the fixed project and reports status only. A synthetic control returned HTTP 401. Revocation of the actual credential requires the operator's dashboard action and a check of that same credential.

```powershell
powershell -NoProfile -File scripts/check-supabase-secret.ps1 -Mode Match
powershell -NoProfile -File scripts/check-supabase-secret.ps1 -Mode Revoked
```

If a separate service uses the exact matched secret, replace it in that service before revoking it. The existing masked workspace verification runner accepts a replacement through its local prompt. [Supabase key management](https://supabase.com/docs/guides/getting-started/api-keys)

The current npm registry still lists Genkit 1.44.0, Genkit CLI 1.46.0 and Zod 3.25.76 as the latest compatible versions for the reviewed paths. The final audit still has nine unique advisories, two high-severity advisories and no critical findings. The nested Zod finding is bounded at the public request layer and no compatible Genkit or Zod 3 update was available. The local application disables Genkit telemetry initialization and reflection and suppresses action spans. Vercel again denied access to deployment environment metadata. Host-level use of Jaeger or vulnerable Baggage handling remains a release gate. The other inherited advisories retain the exposure and mitigations in the table above. [Genkit releases](https://github.com/genkit-ai/genkit/releases) · [Vercel tracing](https://vercel.com/docs/tracing/instrumentation)

The existing public deployment redirected a signed-out workspace visitor to sign-in. Google OAuth sent the expected PartLink callback and S256 PKCE challenge through Supabase, which redirected to Google's account prompt with the correct Supabase callback. The check ended before account authentication. A fresh hosted authenticated browser run, signed-in workflow checks and cleanup remain pending. The existing Gemini credential remains in ignored local configuration, the provider opt-in is unset, and the candidate uses Local guidance.

The startup profile showed substantial work after first paint and before the Search control hydrates. The candidate omits the collapsed tools and activity content from initial rendering. It keeps the typed-input activation gate and loads the disclosure from the bundled code when opened, including when the user opened it before hydration. No new request is required to open the tools.

Three more cold-cache mobile samples at the same 360 × 800 viewport, 1.6 Mbps, 150 ms latency and 4× CPU slowdown measured the following medians. These runs were taken at different times on the same local machine.

| Metric | Prior candidate | Clearance candidate |
| --- | ---: | ---: |
| Initial HTML transfer | 6,336 B | 5,589 B |
| First contentful paint | 1.05 s | 2.60 s |
| Search ready | 4.88 s | 7.06 s |
| First candidate visible | 6.38 s | 8.04 s |
| Search submission to result | 0.97 s | 0.85 s |

The initial HTML recorded a 12% reduction. The measurements do not establish an improvement in end-to-end readiness. Client JavaScript remains at 54 chunks, with 413,803 gzip bytes across them. The three-second target remains open.

The final production build, typecheck, lint, 99 unit tests and 19 targeted Chromium scenarios passed. Coverage included pre-hydration typed input and opening the deferred disclosure, offline repair recovery, Nunito, sign-in and onboarding fixtures, assistant authorization, and loopback OAuth PKCE. The browser build scan found none of the server-side provider or Auth Admin configuration markers. The credential, hosted browser and deployment telemetry gates remain open.

## Release blocker recheck · 6 December 2026

The authenticated Vercel connector verified that `partlink-ai.vercel.app` belongs to the intended project. The project has four production environment variables, zero hidden production variables, and no configured drains. The four variable names refer to the application auth origin, Supabase URL and publishable key, and Google sign-in flag. The project declares no Genkit, Gemini, OTLP, or OpenTelemetry propagator settings. The connector did not expose the platform's internal observability configuration. No configuration or subscription changed.

The candidate still disables Genkit reflection and telemetry initialization and suppresses Genkit action spans. The targeted assistant suite passed all nine tests, covering private data suppression under an injected host tracer, provider bounds and fallback, and bounded request parsing. All 54 browser JavaScript chunks were free of server-only provider and Auth Admin configuration markers. The inherited Zod and Jaeger advisories remain in the lockfile and the mitigations are unchanged. The available evidence supports the application's mitigations and the visible Vercel configuration. It does not verify internal platform instrumentation.

The candidate at `http://localhost:3000` uses the existing hosted Supabase project. The request used the precise localhost callback and S256 PKCE, and Supabase returned HTTP 302 to Google with the expected Supabase callback. This is redirect evidence. Credential revocation, fresh Google account authentication, hosted writes and readback, and cleanup require results from the masked operator steps. The local Gemini credential was present and its opt-in was unset, so the candidate continued to use Local guidance.

Six alternating pairs used the same Chrome session, fresh contexts, dynamic production homepages, 360 × 800 viewport, cold cache, 1.6 Mbps download, 150 ms latency and 4× CPU slowdown. The pre-clearance reference reached Search readiness at 6.29 s median and the first result at 7.63 s. The clearance build reached 6.95 s and 8.46 s respectively. Its median within-pair readiness difference was 0.34 s slower, with slower readiness in four of six pairs. Its HTML was 744 bytes smaller. The first attempted comparison with a prerendered baseline was excluded.

The candidate restores only the dashboard and its browser test to the pre-clearance versions, preserving the masked verifier and other clearance work. Application source, browser tests and package lock now match the production-built reference. Nine targeted Chromium tests passed on that exact build, including pre-hydration input, offline recovery, assistant authorization and loopback Google OAuth. The equivalent build is available on the localhost sign-in link for the operator's live test. The three-second target remains unmet. Benchmark evidence is in `artifacts/phase9g/mobile-paired-dynamic.json`.

## After the verification key revocation

The project owner identified and revoked the named Supabase secret `partlink_sync_verification` in the dashboard and confirmed that the default secret and publishable key were preserved. A direct denial probe using the retired secret was not run. The previous synthetic control exercised the masked verifier only.

After the reported revocation, the deployed homepage, About, sign-in, sitemap, robots and Search Console verification each returned HTTP 200. The unchanged publishable key returned HTTP 200 for hosted Auth settings with email and Google enabled. Anonymous catalogue imports, sourcing requests, participants, offers and workspace records all returned HTTP 401 and SQLSTATE `42501`. A fresh Chromium session used the hosted-backed local candidate to search the guest catalogue and open the repair, verified the signed-out workspace redirected to sign-in, and traced the Google flow through the Supabase HTTP 302, both callback destinations and S256 PKCE. This verifies public availability, anonymous access boundaries and OAuth initiation. Fresh authenticated Google and workspace sync results and any hosted fixture cleanup remain pending.

## Final production clearance

The owner confirmed successful manual Google sign-in. Playwright verified an existing authenticated production session, saved one Arcfield A14 synthetic quotation, and opened a fresh tab. A hosted workspace API read returned HTTP 200 with the saved quotation, and the History entry reopened with the same amount. The app acknowledged deletion of that test record. A second fresh HTTP 200 cloud read and the History check confirmed its removal. The owner separately reported that their repair showed as saved to cloud and appeared after refresh.

The assistant now registers Genkit flows and tools with JSON Schema directly instead of using a nested Zod 3 adapter. The patched application Zod 4.6.7 continues to validate requests, tool inputs and outputs, and the final response. Request byte and collection limits remain in place. The Zod 3 dependency still exists inside Genkit, so this change isolates PartLink's schema registrations without clearing the advisory from the lockfile. The app disables Genkit telemetry initialization and reflection and suppresses action tracing. A fresh authenticated Vercel metadata read showed zero hidden production variables, no project telemetry or provider overrides, and no drains. The inherited Jaeger package remains flagged. The checked app and Vercel project configuration contain no activation path for the vulnerable propagator.

The three-second throttled mobile target remains a performance limitation. The runtime audit lists six high package entries for two unique advisories and zero critical findings. The tested application and project configuration isolate the advisory paths described above. Retain the request bounds, JSON Schema registration, disabled Genkit telemetry, and current Vercel settings. The user-owned Gemini key remains local and untouched. The local provider opt-in is unset, and verification used Local guidance without live Gemini requests.

The release candidate is ready for PR review under these controls. The draft remains local because a Git push on a Vercel-connected repository may trigger a preview deployment. Production deployment requires explicit final approval. The profile-save navigation and optional greeting feedback are outside this release.

After fonts became ready, the existing production History heading computed Segoe UI, while the local candidate repair heading computed Nunito and showed a loaded Nunito face. The premium UI test also verified the actual loaded Nunito glyphs across its checked screens. The current deployment has not received the candidate typography.
