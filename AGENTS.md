# PartLink AI engineering instructions

These instructions extend the user-level engineering standards.

- Phase 4 authorizes local brand and UI work with an editable Figma design. Preserve the public-data boundary, PartGraph source and tests. Sharing or hosting the app and backend integration require separate approval.
- Use [PRD](docs/PRD.md) and [MVP scope](docs/MVP_SCOPE.md) as the scope baseline. Keep competition deliverables, pilot features, and commercial expansion distinct. Record significant decisions and what would change them.
- Use authoritative, version-matched technical sources. Use the relevant product, architecture, UI, AI, PostgreSQL, or defensive security skills as needed. Use Playwright once an app runs and consult GitHub, Figma, or Vercel tooling only for authorized work.
- Treat compatibility, stock, and quotes as separate claims. Each published fit must link to reviewed evidence that covers the exact device configuration and part. Unknown or conflicting evidence must block a positive verdict. Never infer fit from model similarity, a photo, an embedding score, or a seller listing.
- Store the part ID, model and variant constraints, source and locator, evidence review date, and decision basis. Preserve original identifier strings. Distinguish corrected and withdrawn records from current ones.
- Clearly label simulated data wherever shown. Keep it out of real catalogue and supplier results. Capture provenance, permissions, and third-party acknowledgments before publishing. Preserve baseline and new-work records for competition disclosure.
- Minimize personal data. Never require a full serial number or retain images for the basic lookup. Keep private supplier material, records, and API credentials out of public builds and caches. Enforce authorization at the data boundary and test denied access when accounts or writes are added.
- Make the basic workflow responsive, keyboard-operable, text-first, and usable on slow connections. Explain empty, ambiguous, unsupported, and error states in plain language. Keep typed entry usable when PartVision is unavailable.
- Verify supported and unsupported cases together. Before release, check actual mobile and desktop behavior, source links, evidence regressions, accessibility, and payload size. Record what ran and what remains unverified.
- Keep changes local until explicitly authorized. Public deployment, cloud provisioning, paid services, GitHub pushes, and production data changes require approval. Do not change global skills or settings as part of this project.
