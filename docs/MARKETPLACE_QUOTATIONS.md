# Marketplace quotations

A verified supplier with an active supplier role can enable **Accept quotation requests for my published inventory** from their business profile. This lets buyers send a request about its live offers. Turning it off stops new requests. The existing PartRadar invitation-code workflow remains available separately.

A signed-in account with a completed profile can select a listing, save a private draft, and confirm sharing it with that supplier. Keep contact details, exact addresses, serial numbers and private repair information out of notes. The form shares quantity, requirements, preferred fulfillment and the optional required-by date. The quotation queue separates buyer requests from the supplier inbox, with persistent dated activity in the app.

## Lifecycle

- **Draft** is buyer-only. **Requested** creates exactly one existing PartRadar invitation. The supplier may mark it **Under review**.
- **Quoted** records availability, quantity, price, fulfillment and validity. A buyer can request a revision and propose a new unit price, delivery charge or fulfillment method. **Revision requested** blocks acceptance until the supplier submits fresh terms.
- **Accepted** copies the current snapshot and updates the offer and request atomically. Acceptance requires the requested quantity and supplier-reported stock or backorder. Expiry, prior withdrawal, a stale revision, an applicable reviewed compatibility exclusion or a withdrawn publication blocks acceptance.
- **Declined** records the supplier's reason. **Withdrawn** closes the buyer's request. A supplier can withdraw a quotation and return a request to review. **Expired** is calculated from stored deadlines. Requests last up to 30 days, bounded by any required-by date inclusive in UTC.

The queue shows up to 60 visible threads. Buyers can compare current and accepted totals across individually addressed supplier threads, with original currencies and quantities visible. Each thread keeps prior proposals, supplier revisions and the accepted snapshot. Account and invitation ownership restrict who can see them. Supplier eligibility and publication changes block new quotations and acceptance. Accepted terms remain readable by authorized participants.

## Documents and rollout

Print or save the current or accepted quotation as a PDF using RepairIQ's print isolation. The document includes supplier and part identity, quantities, prices, reported availability, fulfillment and validity. Free-text terms and negotiation notes remain in the authenticated thread. Buyers can open agreed costs in RepairIQ and prepare a separate repair estimate.

The migration `20261217120000_marketplace_quotations.sql` depends on the marketplace, inventory and supplier profile migrations. It reuses PartRadar requests, participants and offers. A new event table stores revision snapshots and follows the existing ownership and invitation policies. Retaining the listing identifier and publication timestamp preserves accepted terms even when the original listing is removed.

Acceptance records terms without payment, stock reservations, stock deductions, order creation or a compatibility verdict. Activity is delivered in the application.
