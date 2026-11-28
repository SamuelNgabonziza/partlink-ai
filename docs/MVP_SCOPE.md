# MVP scope

## Phase 2 implementation boundary

Deliver the versioned local catalogue and a tested deterministic fit engine for an exact model and candidate part. This slice supplies the evidence and missing fields that later modules will use. See the [implementation plan](IMPLEMENTATION_PLAN.md).

## Complete FRONTIER//26 SHIP MVP

The technician can identify a device, check a candidate, prepare a supplier enquiry, estimate the repair price and profit from a manually entered supplier quote, then save the job on this device. The supported journey covers laptop keyboards and touchpads with the HP EliteBook 840 G11 as the first fixture. Additional device families are in scope when their data passes review. Geography alone does not define a keyboard layout. [Data feasibility](../research/DATA_FEASIBILITY.md)

| Capability | Demo acceptance |
|---|---|
| PartVision | A preapproved label photo or natural-language request produces editable candidate identifiers through a working assisted flow. Manual entry remains available and the user confirms the match. |
| PartGraph | Show a documented fit for each component category, one documented mismatch or rejected variant, and states for missing and unsupported input. Explain the deciding attributes and link the exact evidence. |
| PartRadar | Create a usable sourcing or clarification request from the result. Preview it, copy it, or hand it to the device share flow for WhatsApp. The user selects the recipient and sends it. |
| RepairIQ | Enter supplier and labour inputs, see the estimated customer charge, profit and margin, and distinguish incomplete, loss and zero-revenue cases. |
| PartAdapt | Opt in to a recent-device list or saved job, reload to reopen it, then clear it. Show the catalogue revision used by any saved verdict. |

**Deferred:** Live supplier integrations, verified inventory, authentication, Supabase, payments, delivery, installation advice, and marketplace operations. PWA installation and offline caching can follow the responsive journey. Supplier quote examples used for a demonstration carry a visible simulated label in saved and shared output.

## Uganda commercial MVP pilot

Use the same evidence-first workflow with the laptop families actually observed in shops. A bounded human-operated RFQ workflow can test supplier response and commercial value once data and contact rules are approved. Track real repeat usage, catalogue effort, and unit economics before expanding. A full marketplace, supplier ingest automation, owner accounts, and demand products require later gates.

## Cut and stop rules

- If rights are unresolved for a data record, hold it out of the public build. If rights prevent a valid demonstration catalogue, secure an alternative source or review a clearly labeled simulation plan with the organizers. A simulation never substitutes for verified public compatibility.
- If the primary family cannot support both component categories with reviewed records, narrow to a source that can or request a scope change. Add a second family only after the core acceptance tests pass.
- If recognition fails evaluation, restrict it to approved samples and re-test. A typed-only build remains useful for local testing, but requires a founder scope decision before it can be presented as the complete MVP.
- A documented variant mismatch requires explicit contradictory evidence. Missing evidence produces unknown. One false documented fit blocks release until resolved.
- No public or judge-facing release without owner approval, an accessible delivery method, reviewed disclosures, and confirmed eligibility. [Roadmap](ROADMAP.md)
