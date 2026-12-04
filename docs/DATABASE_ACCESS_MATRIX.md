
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


## Hosted verification evidence

Synthetic run d49fb0cc-9b33-446c-9b57-16c7af323cbf verified the following through the hosted Data API on 29 November 2026:

- Anonymous access returned the empty public catalogue. Authoring schema access and catalogue writes were denied under a signed-in user token.
- Owners could create their repair jobs and quotations. Other accounts could not read those records, insert a quotation for another owner's job, change the job, or delete the quotation. A technician could not grant themselves supplier access through role writes or user metadata.
- A supplier gained access through an explicit request share and submitted their own offer. An unrelated account and a competing supplier could not read that offer. The competitor could not edit it, the request owner could not impersonate its supplier, and share revocation cut off the supplier's request and offer access.
- Real password sign-in, identity lookup, refresh, and refresh-token denial after logout passed. All five synthetic users were removed and independent MCP queries confirmed no Auth sessions, identities, refresh tokens, or app rows remained.

The hosted test left the catalogue unpopulated and verified publication denial at the client boundary. Positive catalogue publication and withdrawal were covered by the local SQL suite. Public signup and confirmation-email delivery were outside this run.

## Hosted Phase 5D.1 workspace access

| Actor | Workspace access on the development project |
| --- | --- |
| Guest or anonymous Auth session | No records and no usable write operation |
| Permanent user with profile | Read own records. Create, revise or save a tombstone through the revision-checked RPC. |
| Supplier accessing another account | No access through supplier status, request sharing or invitation |
| Signed-in user attempting a direct table write | PostgreSQL denies inserts, updates and deletes, including changes to the user's own rows. |
| Private function owner | RLS limits writes to the permanent account in the session. The role has column grants for inserts and updates, and clients have no membership in it. |

The database validates ownership on reads and writes. The application also matches the session identity to the expected account on every API request. The [ownership guide](DATA_OWNERSHIP.md) covers private browser queues and intentional imports.
