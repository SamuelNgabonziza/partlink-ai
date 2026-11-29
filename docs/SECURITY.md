# Security and data handling

## Boundaries

| Surface | Control |
|---|---|
| Local catalogue and engine | Validate references and scope. Reject expired, withdrawn and unverified evidence. Public evaluation requires approved citations. Include revision and exact evidence in the result. |
| Public build | Use a separately generated approved data subset. Withhold the entire affected model/part pair when any active assertion is held, so a projection cannot hide contradictory evidence and leave a positive claim. A policy flag does not remove restricted bytes from client bundles. Review bundle contents and source licenses before delivery. |
| User photos and text | Prefer on-device processing, bounded file size and dimensions, image type validation, crop preview, and serial redaction. Do not persist raw media, contact records, or identifiers unnecessary for the job. |
| AI provider or OCR output | Treat extracted contents as untrusted. Validate schema and resolve only catalogue IDs. Apply timeout, result bounds, rate limits and budget where relevant. Never let the extractor change evidence, execute actions, or access credentials. |
| Sourcing handoff | Require conscious share action and preview. Escape content in the UI and share text, with no automatic recipient or live send. Omit private data by default. |
| Local work history | Explain per-browser access including shared-device visibility. Make storage opt-in and provide delete/clear controls. Avoid sensitive material and provide a private in-memory fallback. |
| Phase 5B database | Explicit PostgreSQL grants and RLS enforce account and supplier boundaries. Run the local authorization suite before migration approval. |

Residual risks include misleading source interpretation, catalogue staleness, user-entered quote errors, shared devices, and rights or privacy issues. Users should see conditions, quote assumptions and dates. Define a correction procedure, approved retention, and who can process data before a public pilot. Review Uganda-specific and cross-border obligations before remote processing. [Next.js data security](https://nextjs.org/docs/app/guides/data-security) · [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) · [Uganda Data Protection and Privacy Act](https://nita.go.ug/sites/default/files/2025-06/Data%20Protection%20and%20Privacy%20Act%20No.%209%20of%202019.pdf)


## Phase 5B database boundaries

The migrations enable RLS on all app tables. Explicit grants and owner-qualified foreign keys restrict reads, changes and related records by authenticated user. Claim-based anonymous Auth sessions cannot access workspace data. Server-verified identity is required when wiring authentication. Role assignments and compatibility assessments are operator writes. Browser clients use the publishable key. Keep service credentials outside client code and build outputs.

Private catalogue schemas hold reviewed material and editorial records. Only an approved active release is readable anonymously. Publication requires a complete revision approval, reviewed scoped decisions and redistributable citations. A revision containing unresolved or restricted active assertions is rejected as a whole. A correction preserves the previous revision and removes its projection from anonymous access. Public notes and evidence text require editorial review before release.

Customers share only a scoped sourcing request with explicitly selected suppliers. Suppliers cannot read linked repair histories, receive competing offers or edit other suppliers' records. Offer provenance and request scope cannot be reassigned. Manual replies and simulated records retain their labels. Live stock claims require current confirmation.

See the [database access matrix](DATABASE_ACCESS_MATRIX.md) for effective rights. The dedicated hosted development project passed the synthetic Auth and Data API checks for owner isolation, supplier sharing and revocation, and privilege escalation denial. Review retention and consent before introducing synchronization or external participants.


## Phase 5C readiness checkpoint

The hosted test used scoped synthetic accounts, a masked local Auth Admin key, a verified Session Pooler TLS connection, and real signed-in user tokens for Data API checks. The synthetic accounts and dependent records were removed. A separate MCP inspection confirmed the empty Auth and application baseline. Public signup and confirmation-email delivery remain to be tested on a disposable stack. Phase 5C can build application authentication against the verified schema after approval.

## Phase 5C application authentication

The Next.js server verifies Supabase identity before returning private account data or changing a profile. The account route group uses HttpOnly session cookies and private, no-store responses. The app reads assigned roles through existing RLS. The account-type preference personalizes the workspace. The server continues to enforce supplier provisioning separately. The [authentication guide](AUTHENTICATION.md) records the trust boundaries, hosted email settings, and controlled verification steps.
