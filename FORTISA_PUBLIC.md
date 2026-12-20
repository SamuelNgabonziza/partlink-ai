# PartLink AI by Fortisa TIL

PartLink AI is a Uganda-first electronics repair workspace for identifying devices, checking replacement-part compatibility, comparing supplier responses and preparing repair quotations. The current workflow focuses on laptop keyboards and touchpads. [Public application](https://partlink-ai.vercel.app/) · [Project vision](docs/PROJECT_VISION.md)

- **PartVision** accepts typed identifiers and can read a label using browser-local OCR. The user confirms the match.
- **CatalogAI** helps an account owner review and import catalogue records they have permission to use privately.
- **PartGraph** checks the exact model, component and observed configuration against reviewed evidence. Listings and OCR results can suggest candidates. A fit verdict comes from the evidence.
- **PartRadar** supports manual supplier replies and permission-based invitations and offers. The supplier's statement is the source for reported availability.
- **RepairIQ** calculates estimates in supported currencies from the costs and charges entered for the job.
- **PartAdapt** can use opted-in repair feedback and preferences to rank candidates on the current browser. It applies the same compatibility and offer-eligibility checks.

The public guest journey includes labelled synthetic examples. These examples are for training and demonstration. Signed-in users can access account-scoped imports and, where their role permits it, share requests with invited suppliers. The repair assistant provides Local guidance by default. [Catalogue data handling](docs/CATALOGAI.md) · [Supplier access](docs/REVERSE_SOURCING.md) · [Assistant capabilities](docs/GENKIT_ASSISTANT.md)

## Local development status

The local Fortisa workstation adds browser-local CatalogSync preview diagnostics to CatalogAI. Reviewers can see separate supplier offers, exact duplicates, differing specifications and reported prices before choosing a record to save privately. Invalid optional supplier annotations are flagged and left out of the saved row. The preview needs no external service. The public application still serves the existing release. Production readiness depends on the dependency and host telemetry review. [CatalogSync contract](docs/catalogsync/CONTRACT.md)

## Customer data cleanup on the mobile acceptance branch

The release candidate reads the active reviewed Supabase catalogue in guest and account repair workspaces. When no release is available, users can scan labels and continue with an unlisted device, compare replies they enter, and prepare a provisional estimate. Training modes are restricted to the loopback test service. Known synthetic private imports and sourcing requests are excluded from ordinary application reads and rejected by the app on submission.

Supplier onboarding, inventory, published offers, quotations and orders use the existing Supabase schema. This candidate has no hosted acceptance deployment yet. The live site still serves the earlier release. Standalone account repair history still uses a legacy catalogue-bound storage contract, so the customer workspace offers printable estimates and commercial sourcing history while training-mode account save remains test-only.
