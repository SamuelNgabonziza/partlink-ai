# FRONTIER//26 development log

Dates use Africa/Kampala time. Record each event-period product change with its contributor, date, commit or file, and verification. Record third-party resources and permissions when they enter the submission.

## Pre-event baseline through 1 December 2026

- `3ca42676d756e24963566c535c7726efba0f9a30` established the tracked Git baseline on 28 November. The earlier [local baseline and file hashes](PRE_EVENT_BASELINE.md) preserve the research and prototype record. [Phase 3](PHASE_3_WORK_LOG.md) and [Phase 4](PHASE_4_WORK_LOG.md) record the five-module guest app, browser-local OCR and editable Figma design.
- `f0a171277e4fb62be206a57c9715b9b688958485` merged email authentication and onboarding on 29 November. The [Phase 5B](PHASE_5B_WORK_LOG.md) and [Phase 5C](PHASE_5C_WORK_LOG.md) logs record the preceding database and Auth work.
- `afea1872c2f134ac297f9b26f17fe1417d246cf4`, committed on 1 December at 09:20 Kampala time, is the observed pre-event feature tip. It includes opt-in cloud sync and its reviewed migration. The hosted two-account run and cleanup predate the event. [Phase 5D.1 handoff](PHASE_5D1_GITHUB_HANDOFF.md)

## 4 December 2026 · Initial sprint assessment

**Contributors** Founder set the sprint scope and authorized the GitHub handoff. Codex checked the dated evidence, pushed the existing pre-event commit, opened [PR #3](https://github.com/SamuelNgabonziza/partlink-ai/pull/3), and ran the local smoke checks. The PR targets `main` and awaits merge approval. GitHub reported it mergeable. Supabase Preview skipped. The handoff and this log are event-period activities. The application features above remain pre-event work for disclosure.

**Observed** Next.js 16.4.6 started on loopback. All 64 Node tests and three targeted Chromium Playwright cases passed, covering typed lookup, the guest repair journey, and narrow-screen keyboard and compatibility states. A separate Chromium smoke read a synthetic label as Arcfield A14 and `AX-T14-201` without off-origin requests. The journey generated a simulated supplier enquiry, intercepted its WhatsApp handoff, calculated a quotation from a manually entered offer, and reopened and deleted a locally saved job. Hosted read-only checks returned zero active catalogue releases and Google OAuth disabled. Vercel project access remains unverified because the connector requires team authorization.

**Proposed competition-period contributions**

1. Evaluate PartVision on approved label samples and improve model, part, and configuration suggestions. Require user confirmation. Include ambiguous and unsupported inputs and keep manual entry available.
2. Wire the existing catalogue reader to one publication-approved release with keyboard and touchpad evidence for one family. Show an exact fit and a blocked verdict. Keep synthetic training mode visibly separate while source approval is pending.
3. Carry the confirmed part or missing details into a reviewable supplier enquiry, then through manual offer entry, quotation and save. Include real supplier references only with permission and provenance. Label simulated examples throughout.
4. Reuse the Supabase PKCE callback for optional Google Sign-In once authorized. Verify the public HTTPS callback and the signed-out guest journey, then run the full release checks and verify the approved judge URL in a fresh browser.

Use 11 December as the planning deadline while the Devpost rules and schedule disagree. The SHIP submission needs a judge-accessible demo, demonstration material and third-party disclosures. [Official rules](https://frontier26.devpost.com/rules) · [Devpost schedule](https://frontier26.devpost.com/details/dates)

## 4 December 2026 · Competition intelligence implementation

**Git handoff** The founder approved the exact Phase 5D head. Codex checked the hosted Supabase deployment toggle, then merged PR #3 at `5e9b8b39e2771c040f2eb5f03c1561487d9044d9`, synchronized local `main`, and created `feature/frontier26-intelligence`. The local `frontier26-pre-event` tag points to the original 1 December commit. The baseline file and project instructions carried through unchanged.

**New work by Codex during the event**

- PartVision adds a bounded contrast and segmentation retry, labelled-identifier extraction, separator recovery, and single-character OCR corrections for known visual confusions. It retains competing suggestions and requires separate manual part selection after a scan. Tesseract.js 7.0.0 processes images in the browser. [Tesseract.js](https://github.com/naptha/tesseract.js/releases/tag/v7.0.0)
- PartAdapt adds opt-in local ordering within equal evidence tiers. Confirmed corrections and a selected manufacturer preference can move a suggestion up within that tier. Reset and opt-out clear the stored ranking inputs. It stores catalogue IDs and preferences on the device.
- PartGraph explains the entered and required configuration alongside the existing deterministic verdict and evidence. PartRadar ranks offers by fit, reported availability, identifier evidence, condition and landed cost. The selected offer transfers costs to RepairIQ, and its structured fields survive save and reopening. The guest path remains available through all five modules.
- The bundled catalogue remains synthetic because redistribution clearance for real records is unverified. No real parts or supplier records entered the public bundle. The synthetic labels and supplier offers used for verification were generated for testing.

**Measured verification** Chromium `158.0.8127.108` ran the same ten synthetic labels on the pre-event app and the production build. Exact model sets improved from **8/10 to 10/10** and exact part-identifier sets from **9/10 to 10/10**. The new run recovered both candidates from the ambiguous label, rejected the unsupported near-match, and found the compact part number. Both runs made zero off-origin requests and zero non-read requests. The test corpus represents these conditions only. [Recognition benchmark](../tests/browser/recognition.spec.ts)

One confirmed correction moved the expected model from **0/4 to 4/4 first-place results** on four variants of the same synthetic tie. Chromium confirmed persistence across reload and reset. The production check passed 70 Node tests, TypeScript, ESLint, build, and all 29 Chromium browser tests. Under the Chromium throttling profile, the overview search reached its first candidate in 2,552 ms. The longer new-job path took 4,977 ms and the initial dashboard transfer was 171,643 bytes. [Ranking and guest tests](../tests/browser/frontier-intelligence.spec.ts)

After fixing narrow-table price wrapping, the rebuilt app passed the mobile-width Chromium visual audit and both new browser journeys again. WebKit verification could not launch because the pinned browser executable was absent.

## 4 December 2026 · Optional Google Sign-In

Codex added a feature-gated Google button to the existing PartLink sign-in screen, a dedicated callback that exchanges the browser-bound PKCE verifier, and setup instructions for the owner. The local production build, TypeScript, ESLint and 12 Chromium Auth tests passed. The loopback fixture checked the real S256 challenge and verifier, onboarding, cancellation and a callback without an active flow. Hosted Google credentials and callback configuration remain pending. Guest access works independently. [OAuth configuration](AUTHENTICATION.md#optional-google-sign-in) · [Google button artwork](https://developers.google.com/identity/branding-guidelines)

## 4 December 2026 · Zero-cost typed matching

The founder set a strict $0 AI API budget. Codex added a browser-local classifier trained on 36 original synthetic English requests. Typed symptoms can suggest a keyboard or touchpad category. Catalogue matching, user correction preferences, and deterministic evidence requirements govern the rest of the journey. The classifier source is 1,925 bytes gzipped. The existing self-hosted OCR worker remains the image path. [AI design and model review](AI_ENGINE.md)

On 28 fixed synthetic evaluation prompts, the keyword baseline correctly routed 2 of 18 in-scope requests. The local classifier and existing keyword rules routed 17 of 18, with one abstention. Both abstained on all 10 mixed, unsupported, or underspecified prompts. Chromium verified that the typed suggestion fetched neither OCR assets nor off-origin resources and that checking an unselected part still returned insufficient evidence. The constrained dashboard transfer was 173,146 bytes versus 171,643 bytes in the prior run. This run reached the first overview candidate in 2,064 ms. [Evaluation fixtures](../tests/fixtures/repair-intent-cases.mjs) · [Browser checks](../tests/browser/recognition.spec.ts)

All 72 Node tests and eight targeted Chromium cases passed, along with typecheck, lint and the production build. Browser coverage included the OCR-to-saved-quotation guest flow, correction reset and unsupported fit. The reviewed quantized MiniLM checkpoint is 23 MB before tokenizer and runtime assets. The sprint kept the existing dependency set and downloaded no model weights.

## 4 December 2026 · Live Google verification and release handoff

The founder configured the Google provider. Codex verified the Google and email provider flags, the exact localhost callback entries, the live Google prompt, and the signed-out account guard. The founder completed Google Sign-In and shared the resulting PartLink profile setup screen. This route requires a verified Supabase user and the displayed form confirms the account data loaded. The profile form remains available for the founder to complete. The Google flag is enabled in the ignored local environment.

**GitHub handoff** Use `feature/frontier26-intelligence` against `main` in the existing private repository. Suggested PR title is **FRONTIER//26 competition demo**. The PR can cite the OCR and typed-matching measurements above, the guest repair workflow and the live localhost OAuth verification. The 1 December pre-event anchor remains `frontier26-pre-event` at `afea187`.

**Vercel release settings** Use the Next.js preset, repository root, Node.js 24.x and the existing `npm run build` command. Start with the guest judge demo. Its production smoke test used no Supabase credentials and verified typed suggestions, fixture fit, a synthetic supplier enquiry and quotation entry with zero off-origin requests. After deployment approval, verify the judge URL from a signed-out browser, including static OCR assets and the complete guest journey. Confirm the project and preview protection before authorizing the GitHub push. Vercel Hobby eligibility depends on the personal, non-commercial use terms. [Node.js 24 runtime](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [Git deployment behavior](https://vercel.com/docs/git) · [Hobby plan](https://vercel.com/docs/plans/hobby)

For optional hosted accounts, use a stable approved HTTPS origin in `PARTLINK_AUTH_ORIGIN`, the existing Supabase project URL and publishable key, and `PARTLINK_GOOGLE_SIGN_IN_ENABLED=1` after adding that origin's exact Google and email callback paths in Supabase. Add the same HTTPS origin to the Google OAuth client. Keep the Google client secret in Supabase provider settings. [OAuth settings](AUTHENTICATION.md#optional-google-sign-in) · [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

## 5 December 2026 · Production account experience review

The founder confirmed Google Sign-In and profile save on the production domain, then reported inconsistent guest links, account labels and device-saving controls. Phase 7B connects the product and workspace routes to the existing verified Supabase session, adds explicit guest access and shows the saved profile name in account navigation. The Supplier workspace label depends on the database role. Device saves now show their synchronization status beside the action and link directly to History.

The Phase 7B review uses synthetic device records. The production release and the signed-in save and readback on the live domain require separate verification.

## 5 December 2026 · Repair workflow usability

The deployed account build successfully saved the synthetic Arcfield A14. A newly opened workspace fetched the record from Supabase and displayed it in History. Phase 7C reorganizes the existing repair tools around finding the device, checking a replacement, comparing options, and reviewing and saving the repair. The account save controls use the existing ownership and retry rules. The workflow keeps label recognition in the browser and compatibility decisions tied to catalogue evidence.

The production sitemap returned valid XML with the two public pages and no redirect or deployment sign-in prompt. The Search Console sitemap row reported Success and two discovered pages on 5 December. This records sitemap discovery.

## 5 December 2026 · Phase 9A private catalogue intelligence

The founder directed CatalogAI to prioritize authorized data and evidence-backed discovery. Codex added CSV and pasted-list parsing, editable mapping and review, duplicate and conflict checks, private reviewed records, and account-only PartVision discovery. PartGraph evaluates separately reviewed evidence through the existing deterministic engine. Imported listings cannot establish fit or publish catalogue records.

The original synthetic evaluation matched 36 of 36 normalized fields across four lists, classified all six duplicate and conflict cases, and matched seven of eight expected search outcomes. Two isolated PostgreSQL replays passed. The hosted migration requires approval. [CatalogAI implementation and evaluation](CATALOGAI.md)

Chromium verified CSV upload and remapping, confirmed private saves, duplicate blocking, PartVision discovery, and PartGraph handling of unknown, compatible and conflicting evidence. An alternate account could not retrieve the owner’s records. The browser used the isolated Auth and data API fixture. Database RLS was checked separately in PostgreSQL. Lint, typecheck, the production build, 77 Node tests and eight focused browser regressions passed, followed by a passing rerun of the expanded CatalogAI journey.

## 5 December 2026 · Phase 9B evidence-backed PartGraph

The founder requested deeper compatibility reasoning without additional AI spend. Codex connected the existing manufacturer, model, variant, component and assertion records, added ranked clarification from documented configuration choices, and surfaced evidence-backed alternatives and next actions in guest and private PartGraph. Confirmed synthetic replacements carry into the PartRadar and RepairIQ exercise. The existing evaluator still governs all six decisions. The pre-event tag remains anchored at `afea187`.

Nine held-out synthetic cases produced the expected verdicts under both the earlier evaluator and Phase 9B. All nine confirmed alternative sets matched expectations. A separate partial-conflict case excluded the one explicitly opposed candidate admitted by the earlier verdict-only filter. The synthetic revision question narrowed two candidates to one on the first answer, while five additional observations remained necessary to confirm the fit. No restricted OEM research or genuine supplier records were used.

The CatalogAI review verified the four earlier hosted migration entries and strengthened validation for direct inserts into the pending owner-scoped table. Two isolated PostgreSQL replays passed. The checked-in Session Pooler runner verifies the reviewed checksums and can only perform a migration history read and dry run. The hosted migration remains pending. [Phase 9B evaluation and migration review](PARTGRAPH_9B.md)

The local production build, typecheck, ESLint, 81 Node tests and 12 focused Chromium cases passed. The browser verified the ranked question, mismatch block, replacement review, simulated supplier comparison and quotation. The isolated Auth fixture covered private import discovery, cross-account denial, Google PKCE and workspace synchronization. Desktop clarification and mobile confirmed-fit screenshots are in `artifacts/partgraph-9b/`.

## 5 December 2026 · Hosted CatalogAI checkpoint

The founder approved the exact CatalogAI migration conditional on a credentialed dry run. The initial runner stopped safely when its table parser received JSON. Codex reproduced the output on loopback PostgreSQL and corrected the parser. A fresh masked Session Pooler run verified the four existing versions and the sole pending file, then applied that file with no seed or role changes. The dashboard independently confirmed the new history entry.

Hosted PostgreSQL verified account ownership, restricted grants and RLS, authorized import, denied cross-account reads, malformed input rejection and publication denial. The controlled records exercised PartVision search and PartGraph reasoning. Both synthetic identities and their imports were rolled back, and an independent query confirmed zero residue. The application branch remains local. [Hosted verification and Phase 9C checkpoint](PARTGRAPH_9B.md#phase-9c-checkpoint)

## 5 December 2026 · Phase 9C reverse sourcing

The founder requested a technician-to-supplier workflow. Codex extended the existing sourcing schema and added private requests, explicit in-app invitations, supplier-only catalogue matching, offer revision and withdrawal, and evidence-aware comparison. Technicians can decline replies, revoke access, withdraw a request or select an eligible reply and open its terms in RepairIQ. Role grants and supplier profiles remain operator-controlled. The pre-event tag still points to `afea187`.

On original synthetic records, the ranking placed both eligible offers ahead of all eight blocked offers and put the reviewed fit first. The catalogue exercise kept the supported candidate and excluded two opposed parts and one record from a different data class. Two isolated replays of the six local migrations passed. The new sourcing migration remains local pending approval. [Phase 9C implementation and evaluation](REVERSE_SOURCING.md)

Chromium used three controlled accounts and real isolated PostgreSQL for the sourcing journey. The technician’s selected synthetic offer transferred two units at UGX 85,000 and UGX 5,000 delivery into RepairIQ, which calculated UGX 175,000 in sourcing costs. Invitation and offer isolation were checked before sharing and after revocation. Desktop and mobile screenshots are in `artifacts/phase9c/`. Another 12 Chromium regressions passed for CatalogAI, PartGraph, the guest journey, account sync and Google OAuth. ESLint, typecheck, the production build and all 85 Node tests passed.

## 5 December 2026 · Phase 9C hosted security checkpoint

The founder conditionally approved the reverse sourcing migration. Codex stopped the hosted apply after finding that technician-supplied keys selected values from the supplier’s private record. The local correction requires field-level supplier consent and enforces a technical allowlist in PostgreSQL. The review also moved authorization ahead of request locking and aligned the database exclusion check with normalized catalogue identifiers. The dashboard still shows five prior migrations. The corrected checksum is recorded for a new approval.

The technician’s History now lists accepted sourcing terms using existing request and offer records. The entry reopens RepairIQ with the selected quantity and costs. The pre-event tag remains anchored at `afea187`. [Security review and migration checkpoint](REVERSE_SOURCING.md#database-approval)

Two local PostgreSQL replays and all 14 focused Chromium cases passed. The collaboration journey used three controlled accounts. The History test exercised the non-training path with synthetic data and reopened a UGX 74,500 estimate while denying the supplier access to the technician’s History. All 86 Node tests, lint, typecheck and the production build passed. Read-only hosted checks confirmed the public catalogue endpoint, private API denials, and enabled email and Google Auth settings. Phase 9D remains gated on the hosted checkpoint.

## 5 December 2026 · Phase 9C hosted checkpoint passed

The founder approved the revised reverse sourcing SHA-256 `bcb2041ce588448226651069ddf02895c2fe514d46c924e2068dcd46ee49d8d9`. The credentialed Session Pooler dry run confirmed a single pending migration and no seed or role changes. Codex applied only `20261205103000_partlink_reverse_sourcing.sql`. The dashboard and independent Session Pooler query confirmed the resulting six entries.

Three rollback-only hosted identities verified consent, technical field restrictions, request ownership, offer isolation and withdrawal, revoked access, and rejection of a documented incompatibility. The hosted records fed the app’s compatibility, quotation and History calculations. The accepted synthetic case yielded UGX 175,000, and the fictional real-component path yielded UGX 74,500. Hosted workspace synchronization and public HTTPS smoke checks passed. A separate query found zero fixture users, sessions or records remaining. All 86 Node tests, nine focused Chromium tests, lint, typecheck and the local production build passed. The pre-event tag still points to `afea187`. The application branch remains local. [Hosted verification](REVERSE_SOURCING.md#database-approval)

## 5 December 2026 · Phase 9D repair assistant

The founder requested a zero-cost assistant built on Genkit and the existing PartLink intelligence. Codex added eight validated read flows, a guest and account assistant, contextual PartGraph questions, reviewed alternatives, private CatalogAI lookup, PartRadar comparison, and RepairIQ estimates. PartGraph determines compatibility. The assistant provides a draft link after a documented fit, and the existing workflows handle account changes and supplier consent.

All eight original synthetic task selections and structured results matched expectations. Tests preserved compatibility evidence, excluded a documented mismatch, denied cross-account reads, and verified fallback when a controlled adapter failed or timed out. The verified synthetic accepted offer calculated UGX 175,000. Sixteen warm requests to the loopback production build took 19.5 ms at p50 and 62.3 ms at p95. Genkit stayed out of browser code, and no provider was configured or billed. [Phase 9D implementation and evaluation](GENKIT_ASSISTANT.md)

The development UI ran on loopback with synthetic data. All 93 Node tests, 39 distinct Chromium scenarios across fixture runs, lint, typecheck and the local production build passed. The isolated PostgreSQL scenarios verified supplier access, accepted offer costs and History. Desktop and mobile assistant screenshots are in `artifacts/phase9d/`. The pre-event tag still points to `afea187`. This checkpoint is local, with upstream runtime advisories recorded for production review.

## 5 December 2026 · Phase 9D.1 provider readiness and dependency hardening

The founder requested a security review and a path to an authorized pretrained model. Codex moved the application contracts to Zod 4.6.7, retained structured schemas for the existing Genkit flows, and simplified the Next.js boundary to invoke the guide directly. The optional Gemini transport sends only guidance choices for public repair evidence. It preserves deterministic local guidance on failure. The checkpoint used synthetic credentials and transport fixtures. No live inference or billing was activated.

The dependency review resolved the application's direct Zod exposure and removed the extra Next.js adapter. The runtime audit recorded six high package entries and zero critical findings. The full audit recorded four additional development-only high entries. The upstream Zod and OpenTelemetry constraints and deployment mitigations are documented. The pre-event tag still points to `afea187`. [Phase 9D.1 dependency review](GENKIT_ASSISTANT.md#phase-9d1-dependency-review)

All 95 unit tests, 14 focused Chromium scenarios, lint, typecheck and the production build passed. The loopback Developer UI exposed the eight flow schemas and the guide. The browser verified the HTTP rate limit, private catalogue isolation, signed-in synchronization and isolated PostgreSQL supplier workflows. The browser bundles contained no provider or synthetic credential markers. Production and the six hosted migrations were outside the scope of these local checks.

## 5 December 2026 · Phase 9E PartAdapt intelligence

PartAdapt learns from explicit model selections and corrections, printed part confirmations, reviewed component selections, configuration questions answered by the user, requests to rank a candidate lower, and repair completions attested by the user. A preferred supplier can be remembered from a visible offer, and condition and landed budget can be edited in Settings. The workflow shortcut uses the most frequent completed component category among remembered model and part pairs, with recency breaking ties. It opens a new repair with blank configuration and part fields.

The ranker keeps identifier strength first, then uses group correction, confirmation and manufacturer preference in that order. Component feedback uses scores of +3 for a completed repair, +2 for a printed identifier, +1 for a selected component and −2 for an explicit rejection. Each signal applies to the exact model and part. PartGraph allows those preferences to reorder equally supported alternatives and allows familiarity to break ties in question value. Supplier preference, condition and budget each add one point among offers with equal eligibility, fit, specification coverage, availability and request-budget status. Catalogue privacy, part compatibility and offer eligibility still come from their existing checks. The Genkit assistant can apply the same ranking after an explicit per-tab choice to share the current workspace preferences with PartLink. The external provider receives no adaptive records.

Learning is off until consent. The guest workspace and signed-in accounts use separate browser storage. Each account profile is selected by the verified account shown in the workspace. Users can inspect individual records, forget or replace them, clear preferences, reset, or turn learning off and remove the stored profile. The system caps feedback and correction lists at 24 each and stores catalogue or supplier identifiers instead of search text or images. This browser-local storage is accessible to someone with browser-profile control. Cross-device learning and adaptive ranking of real private-catalogue parts remain outside this checkpoint. No migration is needed.

An independent ten-query synthetic evaluation trained the profile with one separate confirmation. Top ranking was 5/10 at cold start, 7/10 with the prior exact-group correction, and 9/10 with PartAdapt. Wrong top results fell from 3/10 to 1/10 against the previous ranker. The remaining error was an ambiguous case where the user's intentionally different target lost to the remembered choice. All nine compatibility and evidence checks remained identical under strongly biased feedback. The isolated warm measurement was 0.042 ms median per lookup for both the prior and adaptive rankers, across 1,000 lookups per mode. The sample profile serialized to 178 bytes. These measurements use synthetic data and establish no real-world accuracy.

All 99 unit tests, 13 focused Chromium scenarios across fixture runs, lint, typecheck and the production build passed. The browser checked guest and account isolation on the same browser, repair completion, assistant explanations, individual deletion, reset and opt-out. Isolated PostgreSQL verified that a preferred supplier can move ahead among eligible offers and that withdrawal removes that priority. Desktop settings and mobile assistant screenshots are in `artifacts/phase9e/`. The production deployment, six hosted migrations and pre-event tag remain unchanged. The Phase 9D.1 dependency findings still require production review.

## 5 December 2026 · Phase 9F premium repair workspace

The founder asked for an assistant-first redesign across public, repair and account workflows. The design adds Midnight Navy and Cloud White surfaces, cobalt actions, violet personalization and teal success accents using the existing Nunito font. The workspace opens a repair question in the existing assistant, and customers can still search the catalogue, scan a label or start a repair directly. Technician sourcing and approved supplier inbox links appear in workspace navigation according to verified access.

The About and authentication screens, assistant and workspace overview received new layouts or visual hierarchy. Shared surfaces, verdicts, review controls and feedback states carry the design through catalogue import, compatibility, sourcing, estimates, History and settings. The clarification skeleton is static, and visual transitions follow reduced-motion preferences. The assistant handoff consumes the question once from the active tab and clears it. The existing assistant, compatibility rules, account permissions, sync and migration code remain in place.

The Phase 9E baseline passed six targeted Chromium checks, and 38 comparison captures were saved under `artifacts/phase9f/before/screens/`. The production build emitted 54 static JavaScript chunks totalling 413,746 gzip bytes, up 2,539 bytes (0.62%) from 411,207 at the same chunk count on Phase 9E. This is the sum over individual chunks. Browser loading latency was not compared. No dependencies were added. The inherited Genkit runtime and development dependency findings remain open for production review. The December 1 tag still points to `afea187`. [Dependency review](GENKIT_ASSISTANT.md#phase-9d1-dependency-review)

On the local production build, the median First Contentful Paint was 492 ms at 1440 px in light mode and 436 ms at 390 px in dark mode. Each measurement uses five fresh Chrome contexts on loopback after a warm-up. All 99 unit tests passed. The synthetic evaluations preserved 8/8 Genkit tool selections and output contracts, 9/9 PartGraph decisions, zero unsafe alternatives, and 9/10 adaptive top-ranked results compared with 7/10 using exact-group corrections.

All 45 Chromium scenarios passed using local authentication fixtures and isolated PostgreSQL. They covered guest recognition through saved estimates, consent and account isolation, cross-context sync, supplier invitations and offer status, RepairIQ History, and OAuth PKCE. The tests checked keyboard navigation, light and dark appearance, and reflow at representative widths from 320 to 1920 px. The quotation contrast regression was fixed and retested. A final build, lint, typecheck and focused Chromium rerun verified the About contrast correction in both themes. Local HTTP checks returned 200 for the Search Console verification file, XML sitemap and robots text. The private workspace and Google callback returned `noindex, nofollow`.

The after screenshots are in `artifacts/phase9f/after/`, including the original guest repair stages under `workflow/screens/` and catalogue review, compatibility and sourcing cases under `journeys/`. The comparison set does not cover every signed-in state before the redesign. Physical-device and screen-reader testing, live Google sign-in and hosted synchronization were outside this checkpoint.

The follow-up Playwright checks verified computed Nunito across the guest repair stages, public pages, assistant results, account and recovery screens, private catalogue and sourcing, and consumer, technician and supplier settings and workspaces. The checks covered desktop and mobile widths in light and dark modes. Chromium reported glyphs from the bundled Nunito variable font on the dashboard and in the assistant output. All 99 unit tests passed again, including eight structured Genkit flows and the controlled Gemini adapter and fallback tests. The local provider opt-in is unset, and the browser displayed Local guidance. The existing credential remains in the ignored local environment file. This run did not contact Gemini.

## 5 December 2026 · Phase 9G integrated evaluation

Codex extended the isolated PostgreSQL browser scenario so one technician can start with a symptom, find a reviewed private catalogue candidate, answer the connector question, reject a documented mismatch, open the supported alternative and continue from the assistant into a sourcing draft. The same run covers supplier invitations, offer comparison, explicit preferences, RepairIQ and History. Three added held-out PartGraph cases brought the set to 12. Both engines returned the expected verdict in all 12, and the current engine returned the expected sets of documented alternatives.

The founder ran the masked hosted verifier. It confirmed the six existing migrations, consent, access controls, sync and History and returned zero leftover fixtures. Codex confirmed the hosted email and Google settings and anonymous denial for five private tables. Fresh authenticated browser verification remains pending. The Genkit assistant stayed in local guidance mode. The development minimatch package received one compatible patch. Two unique high-severity advisories remain in the inherited Genkit dependency paths.

Codex checked the published SHIP requirements, updated the local submission draft, and preserved the December 1 tag. The evaluation branch remains local. [Release evaluation](PHASE_9G_RELEASE_EVALUATION.md) · [Submission draft](FRONTIER_26_SUBMISSION.md)

## 6 December 2026 · Phase 9G local checkpoint

The production build, lint, typecheck and 99 unit tests passed. Across the full Chromium run and its focused correction, all 46 distinct scenarios passed. The final nine-test checkpoint used isolated PostgreSQL and independent accounts for onboarding and connected sourcing. Nunito, real Chromium glyph rendering, reflow and the targeted accessibility checks passed. Across three constrained mobile samples, median Search readiness was 4.88 s and the first result was visible at 6.38 s. Hosted browser authentication and current deployment telemetry remain release gates.

The clearance follow-up added a masked exact-key comparison and a read-only rejection check for the existing Supabase project. The synthetic control returned HTTP 401. The production Google redirect and both callback destinations were confirmed up to the Google sign-in prompt. The audit still reports two unique high-severity advisories with no compatible upstream update in the reviewed paths. Vercel environment metadata remained access-restricted.

The dashboard now defers rendering its collapsed tools and activity until opened. Initial HTML transfer fell from 6,336 B to 5,589 B. A separate throttled run measured 7.06 s median search readiness and did not establish a speedup. The pre-hydration, offline and accessibility checks passed. All 99 unit tests, 19 targeted Chromium scenarios, lint, typecheck and the production build passed. Credential rotation, hosted authenticated browser checks and telemetry verification remain open. [Clearance evidence](PHASE_9G_RELEASE_EVALUATION.md#final-clearance-follow-up--6-december-2026)

The release blocker recheck verified the Vercel project's visible production metadata and found zero hidden production variables and no drains. Nine assistant security and fallback tests passed. The current localhost build used the expected S256 handshake with hosted Supabase. The account login and sync test still require operator participation.

In six paired cold-cache mobile runs, deferred dashboard rendering was slower in four pairs and had a 0.34 s slower median within-pair Search readiness. Codex restored the earlier dashboard and its pre-hydration test while keeping the masked key verifier. The restored baseline measured 6.29 s median Search readiness under that profile. The three-second target remains open. [Release blocker recheck](PHASE_9G_RELEASE_EVALUATION.md#release-blocker-recheck--6-december-2026)

The owner revoked the named Supabase verification secret in the dashboard and preserved the default and publishable keys. Post-revocation checks passed for production public routes, hosted Auth through the publishable key, anonymous denials for five private tables, guest lookup and hosted Google OAuth initiation. A direct denial probe with the retired secret and fresh signed-in Google and workspace sync remain unverified. [Post-revocation evidence](PHASE_9G_RELEASE_EVALUATION.md#after-the-verification-key-revocation)

The owner confirmed Google Sign-In and a saved repair after refresh. Playwright independently reopened a synthetic production quote from a fresh cloud read in History and verified its removal after cleanup. The final local change isolates assistant contract registration from the nested Zod 3 adapter. The production build, lint, 99 unit tests and four focused browser scenarios passed across the assistant run and the fresh-server dashboard rerun. The release PR draft is local and production deployment awaits final approval. [Release PR draft](PHASE_9G_RELEASE_PR.md)
