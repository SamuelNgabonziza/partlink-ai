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
