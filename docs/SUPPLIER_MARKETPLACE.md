# Supplier marketplace

Open **Marketplace** from the repair workspace to search published stock. Use part numbers, device models, manufacturer, component name, category, or supplier town and country code. Filter by condition and reported availability. Price filters and price sorting require one currency. Results are ordered and paginated at the server, 20 per page.

An exact identifier match describes a catalogue identifier. Potential alternatives share the submitted manufacturer, device model and category. Neither establishes fit. A listing may carry a supplier declaration. Where PartGraph finds a matching reviewed public catalogue entry, the product page can evaluate separately observed configuration details and display the independently sourced result and citations. Supplier specifications and claims never populate that assessment.

An authorized technician can open an editable private PartRadar draft for a published keyboard or touchpad. PartLink rechecks the listing when opening that draft. Only public part identifiers, component type and currency carry over. The technician reviews and confirms the request, invites suppliers through the existing consent workflow and uses an eligible accepted reply to open a RepairIQ quote. Browsing or drafting never reserves stock.

## Publication

In **Supplier inventory**, choose **Publish offer** and confirm both offer permission and approval of the public component name, business name, town, country code and allowlisted specifications. Supplier fit declarations are optional. Catalogue originals and business contact data remain private. Previously published inventory must be saved with the new marketplace consent before appearing here.

Only an active supplier with a currently verified business profile and eligible original catalogue rights can publish. Withdrawals, lost verification, role removal and trading-profile deletion remove affected listings from uncached reads. Reinstated eligibility requires a fresh publication save. Public supplier URLs use a separate random identifier from account and invitation identifiers.

## Rollout

The additive migration `20261217110000_supplier_marketplace.sql` depends on the Phase 12A and 12B migrations. It adds the public projection to existing stock rows and adds narrow read functions. Apply it in migration order only after hosted approval. Products and suppliers have browseable pages without indexing, payments, stock reservations, checkout, or direct public messaging.
