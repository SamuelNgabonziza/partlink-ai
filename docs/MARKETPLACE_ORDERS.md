# Marketplace orders

From an accepted marketplace quotation, the buyer confirms the agreed terms and places one order. The database rechecks the quoted revision, validity, publication, supplier eligibility, invitation, inventory and any applicable reviewed exclusion. The order copies the accepted terms and retains private participant identifiers. Repeating the action opens the existing order.

## Stock and fulfilment

- A new order holds the full quantity while the supplier decides. The hold lasts up to 48 hours and ends sooner when quotation validity runs out. Suppliers can confirm or reject the order. An expired or cancelled order requires a fresh quotation for another order.
- A confirmed order keeps its reservation through preparation and any collection-ready step. Buyers or suppliers can cancel before handover. Cancellation, rejection and expiry remove the hold from available-to-order calculations without changing physical stock.
- Suppliers record dispatch for deliveries or handover for collections. That transition deducts physical stock once. Only the buyer can confirm receipt and mark the order completed. Fulfilment updates are visible to participants in the timeline.
- The inventory page shows physical, reserved, available-to-order and fulfilled quantities. Public marketplace availability accounts for outstanding holds without showing their counts. Inventory changes may not lower physical quantities below a live hold or change its part identity, condition or currency.

The order summary uses the existing print-to-PDF path. It includes order reference, supplier business name, part identity, prices, quantity, fulfilment method and the accepted revision. Free-text negotiations and fulfilment notes stay in the participant workspace.

## Phase 12F boundary

A payment integration should link its own provider references and verified payment events to the immutable order ID, currency and agreed total. Payment state belongs to a separate record. Order placement, reservation, dispatch and receipt carry no proof of payment. Credentials, provider secrets and sensitive payment data belong outside order records and print documents.

The additive migration `20261219120000_market_orders.sql` creates the order and audit tables, links them to accepted quotation events and inventory, and adds participant policies and transactional functions. Apply only after hosted approval. Pending expiry is calculated from its stored deadline on each relevant read and write. No worker is required.
