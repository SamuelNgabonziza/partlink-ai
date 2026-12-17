# Supplier inventory

Open **Your account → Supplier business profile → Manage supplier inventory**. A signed-in user with a saved business profile can track their private inventory while business verification is pending. Add one reviewed part directly, or use CatalogAI CSV and its browser-local CatalogSync diagnostics. Both paths use the existing authorization, reviewed-save endpoint and normalized duplicate protection. New catalogue rows show as untracked until you save stock settings.

Search by manufacturer, model, category or part number. Filter by availability, low stock or publication and page through 20 records at a time. Low stock means one to five units explicitly marked in stock. Untracked rows do not assert availability. Open a record to update its reviewed technical details, condition, reported availability, quantity, and selling price. Stock and selling price are stored with the original UGX, KES or USD currency. Existing original import data, rights and source references are preserved.

Inventory uses the approved private identity in `catalogue_imports` and a separate `supplier_inventory` row per identity. PostgreSQL serializes updates and compares their revisions, including the first stock save. Reload after a stale revision warning. A duplicate identity or invalid stock/price rolls back the entire save. This phase tracks a supplier declaration. It does not reserve units when an offer is accepted or publish any PartGraph compatibility claim.

## Publication

Select **Publish offer** and confirm publication rights at save time. This pilot allows only supplier-created catalogue records, an active supplier sourcing role and a verified business profile. Private-use permissions, licensed imports and synthetic rows cannot publish. Offer readback rechecks business verification and role authorization. When a profile or role loses eligibility, the offer is removed from anonymous results. A new review or role assignment requires a fresh publication save. Set visibility to **Private** to withdraw an offer.

The uncached public page exposes only the listed component identifiers, condition, reported availability, currency and selling price. It exposes no supplier contact details, exact stock quantity, private catalogue references, original import payloads or internal costs. Offer search across sellers, direct public enquiries, fulfilment, payments and reservations are outside this milestone. Compatibility and transactional sourcing still use the existing PartGraph and consent-based PartRadar workflows.

## Migration and verification

Apply the additive migration `20261217100000_supplier_inventory.sql` only after hosted review and approval. It depends on the Phase 12A business profiles and leaves the existing supplier sourcing and catalogue RLS policies in place. If you are bringing both phases to a new environment, apply them in migration order.

Use the local database test runner to replay migrations and exercise RLS, publication and two concurrent writes. The Chromium catalogue and supplier flows use synthetic Auth and isolated PostgreSQL through `PARTLINK_SOURCING_DB_TEST=1`.
