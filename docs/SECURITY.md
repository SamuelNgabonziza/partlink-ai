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
| Future database | Require server-enforced authorization, tenant isolation, least-privilege roles, explicit PostgreSQL grants and RLS. Test allowed and denied actions on local fixtures. Keep service credentials server-side. |

Residual risks include misleading source interpretation, catalogue staleness, user-entered quote errors, shared devices, and rights or privacy issues. Users should see conditions, quote assumptions and dates. Define a correction procedure, approved retention, and who can process data before a public pilot. Review Uganda-specific and cross-border obligations before remote processing. [Next.js data security](https://nextjs.org/docs/app/guides/data-security) · [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) · [Uganda Data Protection and Privacy Act](https://nita.go.ug/sites/default/files/2025-06/Data%20Protection%20and%20Privacy%20Act%20No.%209%20of%202019.pdf)
