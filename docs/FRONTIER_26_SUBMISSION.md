# PartLink AI · FRONTIER//26 SHIP draft

## Project description

PartLink AI helps electronics repairers move from a device label or symptom to an evidence-backed replacement and an itemized estimate. A technician can confirm the device, check which part fits, send a request to a supplier they choose, compare the replies and reopen the accepted terms in History. Guests can explore the synthetic repair workflow before creating an account.

Similar-looking parts can use different connectors, layouts or revisions. PartLink separates compatibility evidence from seller claims and prices. When a configuration detail is missing, it asks a question that distinguishes the remaining candidates. It excludes documented mismatches from eligible offers, even when those offers cost less.

## What we built during the event

The December 1 baseline at `afea1872c2f134ac297f9b26f17fe1417d246cf4` predates FRONTIER//26. It already included a repair workspace and account synchronization. The dated log records the later recognition, ranking and deployment work and the specific contributions in Phases 9A–9F. [Baseline](PRE_EVENT_BASELINE.md) · [Development log](FRONTIER_26_WORK_LOG.md)

- **9A–9B.** CatalogAI maps and normalizes authorized CSV and pasted data, then requires review before private use. PartGraph links fit decisions to configuration and independently reviewed evidence and ranks the next question by how well it distinguishes candidates.
- **9C.** Reverse sourcing lets technicians choose whom to invite. Suppliers can compare a request with their private catalogue, explicitly share selected technical fields and submit terms. The accepted cost, quantity and delivery transfer to RepairIQ and History.
- **9D–9E.** Eight read-only Genkit flows guide the repair and validate structured results. PartAdapt uses explicit corrections, confirmed selections and recorded outcomes to reorder eligible suggestions. Users can inspect, reset or turn off learning. The demo uses deterministic Local guidance. The optional Gemini adapter is separate and live inference has not been verified.
- **9F.** The Nunito workspace starts with a repair question and adapts navigation to the permissions of consumers, technicians and suppliers. Evidence, conflicts and clarifications remain visible through the handoff.

## Technology and potential impact

Next.js renders the responsive workspace. Tesseract.js runs optical character recognition in the browser. Genkit orchestrates typed PartLink tools, Zod validates contracts, and the application computes fit and costs with deterministic logic. Supabase Auth and PostgreSQL row-level security scope records to their owners and explicitly invited suppliers. Vercel hosts the earlier public prototype. Typography uses Nunito under the SIL Open Font License. Codex assisted with implementation and evaluation. The public training catalogue, devices and supplier offers are synthetic. Private imports require appropriate rights and stay account-owned. [Architecture](ARCHITECTURE.md) · [Data ownership](DATA_OWNERSHIP.md) · [Assistant implementation](GENKIT_ASSISTANT.md) · [Nunito license](../src/app/fonts/OFL-Nunito.txt)

Potential pilot metrics include time to identify a replacement, wrong-part orders, quote turnaround and repair completion. A technician subscription or supplier workflow could be evaluated after a pilot. Current tests establish fixture behavior. Commercial participation, customer revenue, production traffic and real-world accuracy have not been established.

## Demo and submission assets

Show a synthetic Arcfield A14 touchpad problem. Confirm the model, review the candidate and the connector question, and show how the wrong connector rules the first part out. Open the documented alternative, review the sourcing draft, and switch to the synthetic supplier account to answer. Return to the technician to compare the offer, accept it, review the estimate and reopen the accepted terms from History. Show one consented preference and how to reset it.

The existing public prototype is [partlink-ai.vercel.app](https://partlink-ai.vercel.app/). Phase 9G is a local release candidate. Use the captured candidate screenshots when describing these new features and label their environment. Add authorized team names and roles in Devpost and confirm judge access to every link before submission. The official listing allows a demo video or screenshots and requests the source repository where available. The listing and rules show different deadline and eligibility wording, so confirm both with the organizers. [Submission guidance](https://frontier26.devpost.com/#requirements) · [Official rules](https://frontier26.devpost.com/rules)
