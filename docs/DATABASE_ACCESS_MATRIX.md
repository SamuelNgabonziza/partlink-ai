
# Phase 5B database access matrix

| Relation | Anonymous | Signed-in owner | Authorized supplier | Trusted operator |
|---|---|---|---|---|
| Catalogue releases | Read current approved release | Same | Same | Publish or retire releases |
| Catalogue revisions, models, parts, assertions and citations | None | None | None | Curate, review and publish |
| Profiles | None | Read, insert and edit own display name | Same for own profile | Account maintenance |
| Account roles | None | Read own assignments | Same | Assign or revoke consumer, technician and supplier capabilities |
| Preferences and saved devices | None | Manage own records. Saved-device writes require history opt-in | Same for own records | Account maintenance |
| Jobs, identifications, quotations and line items | None | Manage own records. Ownership and parent links are fixed on creation | Same for own records | Account maintenance |
| Compatibility assessments | None | Read own assessments | Same for own records | Evaluate and record decisions |
| Supplier profiles | None | None without supplier role | Read and edit own trading name | Provision verified suppliers |
| Sourcing requests | None | Read, create and edit until opened. Close or cancel after opening | Read explicitly shared open or closed requests | Administration and retention |
| Request participants | None | Read, share and revoke access on own requests | Read own invitations while supplier role is assigned | Administration and retention |
| Supplier offers | None | Read own request's offers. Create, edit and delete manual replies | Read and submit own offers on shared requests. Edit only while open | Administration and retention |

Every application table enables RLS. Authenticated user policies exclude anonymous Auth sessions and scope access using the verified user ID via `auth.uid()`. Explicit column grants block ownership reassignment, role changes, catalogue publication and offer provenance changes. Owner-qualified foreign keys keep quotes, identifications, assessments, line items, requests and participants within the correct account.

Supplier access follows the current membership and share, so either revocation removes access. Suppliers withdraw their offers through status. Request owners can close or cancel requests and cannot change authenticated offers or delete parent requests from the client. A supplier offer is attributed to the signed-in supplier and scoped to the shared enquiry. A manual offer has its own source label, can be marked simulated and carries no authenticated supplier identity. Offer reads display observation and expiry as supplied. An expired, withdrawn or simulated record cannot be presented as current stock.

## Policy inventory

- `current_catalogue_read` permits only the active release. The authoring schema has no browser policies or schema usage grants.
- `owner_only` and the restrictive `permanent_account` policy protect the account and repair relations. Grants give account-role and assessment rows only read access to their owners.
- `saved_devices_opt_in_insert`, `saved_devices_opt_in_update`, `saved_devices_current_release`, `identification_current_release` and `identification_current_release_update` add consent and active-release requirements.
- `supplier_profile_owner`, `request_owner`, `participant_owner`, `participant_supplier_read` and `request_supplier_read` define participant visibility. `offer_customer_read`, `offer_customer_manual`, `offer_supplier_read`, `offer_supplier_insert` and `offer_supplier_update` enforce provenance and access.
- `service_role` has no application relation grants. The operator procedures are invoker-only in private schemas. A provisioned trusted writer and a verified user session will be needed before adding hosted publishing or assessment writes.
