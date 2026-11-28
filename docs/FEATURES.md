# Feature portfolio

| Module | SHIP prototype | Commercial direction and gate |
|---|---|---|
| PartVision | AI-assisted extraction from a cropped label or natural-language request, with editable candidates, confirmation, and manual fallback. | Expand recognition when evaluation supports it. It never creates fit evidence. |
| PartGraph | Core feature. Resolve reviewed assertions between an exact model configuration and a part or assembly. Show evidence and abstain when appropriate. | Expand with licensed sources, reviewer workflows, traceable supersession, and independently scoped bench tests. |
| PartAdapt | Optional local preferences, recent devices and searches, frequently requested parts, and saved jobs with clear/delete controls. | Add opt-in sync when shared use justifies accounts. Distinguish display preferences from permissions. |
| PartRadar | Edit and copy a structured enquiry or open an OS share flow for WhatsApp. The technician chooses recipients and sends it themselves. | Start with opt-in, human-operated RFQs. Add a commercial supplier network, authenticated delivery, expiry, reply tracking, and stock freshness once suppliers participate. |
| CatalogAI | Out of scope. Use a small manually reviewed dataset. | Propose mappings from permitted supplier files. Human review checks identifier collisions, private pricing, duplicate rows, and model claims. Imported rows begin as drafts. |
| RepairIQ | Compare manually entered supplier quotes and calculate landed sourcing cost, customer charge, estimated profit and margin. | Add turnaround, warranty, and repair-versus-replacement scenarios after usage and data quality are validated. |
| PartExchange | Out of scope. | Offer used parts after condition grading, evidence and dispute procedures, returns, and fulfillment are in place. |
| DemandIQ | Out of scope. | Provide aggregate demand summaries once participation supports minimum cohort thresholds. Suppress identifiable or sparse results and assess re-identification risk. |

## Module boundaries

PartVision proposes identifiers. PartGraph publishes the compatibility verdict. PartRadar links an offer to that verdict while maintaining its own stock timestamp and terms. CatalogAI can create drafts. PartAdapt changes presentation and has no effect on the underlying decision. RepairIQ consumes explicit prices and assumptions. PartExchange manages resale state. DemandIQ receives minimized, approved aggregates.

## Change policy

Stage 2 implements PartGraph only. For SHIP, protect the five connected capabilities and cut breadth first, including a second family, extra recognition modes beyond the intended image and text paths, supplier accounts, and PWA polish. If any core capability cannot meet its gate, escalate the release decision. [MVP scope](MVP_SCOPE.md) · [PRD](PRD.md)
