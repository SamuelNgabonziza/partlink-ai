# Data ownership

| Data | Owner and location | Access and retention |
| --- | --- | --- |
| Guest defaults, opted-in recent devices and saved repairs | Browser profile, `partlink.workspace.v1` | Anyone using that browser profile can open the guest workspace. Guest clearing and local history settings govern retention. Signing in leaves these records in place. |
| Account pending operations and conflicts | Verified owner, browser keys prefixed with `partlink.sync.v1.<account-id>.` | Other accounts' queues are excluded from recovery. Queued snapshots survive logout for the same owner. Browser storage is unencrypted and clearing site data may lose pending edits. Use separate browser profiles on shared devices. |
| Active cloud history | Supabase, owning profile | The user session, expected account and RLS restrict reads and writes. Visible history is held in memory. Cloud deletion clears content and preserves a revision marker. |
| Saved preferences | Owner's cloud defaults and a separate device retry setting | Currency, component category and device-history choice can travel with the account. Automatic retry is enabled independently per browser. |
| Training catalogue | Checked-in public synthetic fixture | Assessment snapshots contain allowlisted model, configuration, part, catalogue revision, verdict and source references. Their provenance is synthetic. |
| Approved public catalogue | Phase 5B release projection | The existing editorial process controls publication. Import and private saves cannot publish records. |
| Restricted research | Excluded local research files and private catalogue schema | Outside the sync inputs, build and public API. |
| Supplier information | Manual entries in an owner's private repair, or separately authorized Phase 5B sourcing records | Saving a draft or entering a reply sends no invitation and makes no stock claim. Simulated replies retain their label. Phase 5D creates no supplier-shared records. |

PartVision uploads the selected model and, within a repair, allowlisted configuration choices. OCR runs in the browser. Photos, scans, raw label text, location, supplier notes and editable enquiry text stay out of the outgoing snapshot. PartRadar retains quantity, requirements, supplier display labels, prices, currency and the selected reply. A generated enquiry can be rebuilt from the saved draft. Keep personal information out of requirements and supplier labels.

Account repair history is explicitly saved. Switching off automatic history stops future device additions. Existing cloud records can be removed one at a time. A model bookmark stores a model selection only. The associated repair retains its device configuration, catalogue context and full quotation inputs.
