# PartLink AI

PartLink AI is a proposed Uganda-first platform for identifying electronics, checking replacement-part compatibility, and sourcing the right part. Its first users would be laptop repair technicians. The commercial ambition extends to device owners, retailers, and suppliers across East Africa and, after local validation, other markets.

See the [Fortisa TIL public project overview](FORTISA_PUBLIC.md) for the implemented workflow and its data boundaries.

**Status on 28 November 2026.** The local technician workspace has an editable design handoff, light and dark themes, and a product landing page. Its browser workflow uses a synthetic catalogue. The restricted HP catalogue remains available to the isolated research fixture and its tests. [Pre-event baseline](docs/PRE_EVENT_BASELINE.md) · [Phase 4 work record](docs/PHASE_4_WORK_LOG.md) · [Design system](design/design-system/README.md)

## Proposed first release

The FRONTIER//26 SHIP target connects AI-assisted identification, documented compatibility, a shareable supplier request, quotation and margin calculation, and user-controlled local repair history. The HP EliteBook 840 G11 is the first fixture for keyboards and touchpads. Expand by verified family and part. Guest workflows remain local. Supplier integrations, logistics, payments, and the full marketplace are deferred.

## Run locally

Use Node.js 24.12 or later in the 24.x line. On Windows PowerShell:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open `http://127.0.0.1:3000` for the workspace or `http://127.0.0.1:3000/about` for the product site. Search for `Touchpad for Arcfield A14, AX-T14-201` or choose **New repair job** and use the synthetic OCR label. Confirm the candidate, then choose the wide connector to see a documented synthetic fit. Enable local history in Settings to save a job. The app requires no credentials and binds to loopback.

Run `npm.cmd test`, `npm.cmd run typecheck`, and `npm.cmd run lint`. For a production-like check, run `npm.cmd run build`, then `npm.cmd run test:browser` with Google Chrome installed. The Playwright suite starts the production server on port 3100. Use `npm.cmd start` to open that build on port 3000 yourself. OCR assets are prepared locally by the development and build commands, then fetched from the local app only when a scan starts.

[Architecture](docs/ARCHITECTURE.md) · [Data contract](docs/DATABASE.md) · [AI engine plan](docs/AI_ENGINE.md) · [API specification](docs/API_SPECIFICATION.md) · [Testing](docs/TESTING_STRATEGY.md) · [Security](docs/SECURITY.md) · [Implementation plan](docs/IMPLEMENTATION_PLAN.md)

| Document | What it covers |
|---|---|
| [AGENTS.md](AGENTS.md) | Project-specific engineering instructions |
| [Project vision](docs/PROJECT_VISION.md) | Users, value proposition, and long-term direction |
| [PRD](docs/PRD.md) | Requirements, acceptance, architecture, and quality |
| [Features](docs/FEATURES.md) | The eight modules and their release boundaries |
| [User workflows](docs/USER_WORKFLOWS.md) | Primary and exception paths |
| [Business model](docs/BUSINESS_MODEL.md) | Revenue hypotheses and pilot economics |
| [MVP scope](docs/MVP_SCOPE.md) | Demo, Uganda pilot, and stop conditions |
| [Roadmap](docs/ROADMAP.md) | Approval and evidence gates, including SHIP requirements |
| [Validation plan](research/VALIDATION_PLAN.md) | Field research, product benchmarks, and AI evaluation |
| [Data feasibility](research/DATA_FEASIBILITY.md) | Manufacturer evidence, curation, and decision rules |
| [Competitor analysis](research/COMPETITOR_ANALYSIS.md) | Sourced comparison and differentiation tests |

The restricted catalogue, its original compatibility tests, the research and design archives, and the dated disclosure record are retained in the owner’s local workspace. A clean checkout runs the synthetic workflow and browser tests. Full OEM fixture verification requires the separately retained local material.

The [Supabase setup](supabase/README.md) and [Phase 5B plan](docs/PHASE_5B_DATABASE_PLAN.md) describe database preparation and review gates. The [authentication guide](docs/AUTHENTICATION.md) describes Phase 5C account setup, routes and hosted email verification. Technical choices, thresholds, and model selection remain proposals. The [roadmap](docs/ROADMAP.md) records what must be approved before implementation or release.
