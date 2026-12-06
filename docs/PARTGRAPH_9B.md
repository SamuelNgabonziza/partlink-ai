# PartGraph Phase 9B

PartGraph follows relationships in the existing catalogue from manufacturer to family, model, hardware variant, component and manufacturer part number. Each fit assertion has an exact model and part scope, configuration constraints and reviewed citations. A private CatalogAI entry can locate this evidence by exact manufacturer, model or registered alias, part number and category. The listing remains separate from the fit decision. Its specifications, price and availability stay attributed to the importer’s source.

The existing deterministic evaluator still owns all six verdicts. PartGraph tests documented values against that evaluator to rank missing details by how they separate remaining candidates. It asks one question at a time, lets users skip details and recalculates as they confirm observations. It prioritizes confirmed alternatives and labels possible fits with their outstanding checks. An applicable documented exclusion removes an alternative even when other evidence is awaiting more information. No model, inference service or additional dependency is required.

The demo fixture covers two keyboard revisions with overlapping connector, width, layout, lighting and voltage requirements. The touchpad examples cover independently reviewed conflicts and absent evidence. All fixtures are original and synthetic. The exact, confirmed synthetic fit can pass from private PartGraph to the existing PartRadar and RepairIQ exercise. That handoff carries only allowed public fixture identifiers and observations. Real catalogue publication and supplier collaboration require separately authorized data and independently reviewed evidence.

## Evaluation

Run `node --test tests/partgraph-9b.test.mjs`. The [held-out inputs and expected results](../tests/fixtures/partgraph-9b-evaluation.mjs) cover combinations set aside from the UI example. The old decision rules and the new engine receive the same synthetic evidence so that the comparison measures reasoning and recommendation behavior independently of coverage changes.

| Check | Result |
| --- | --- |
| Exact compatibility verdict | 9/9 for the previous evaluator and 9/9 for Phase 9B. Together the cases cover all six verdicts. |
| Missing and invalid details | 3/3 expected conditional or insufficient-information outcomes. |
| Conflicting reviewed evidence | 1/1 correctly reported as conflict. |
| Confirmed alternative sets | 9/9 exact sets, including cases where the correct set is empty. |
| Unsafe recommendation under partial conflict | 1 explicitly opposed candidate admitted by a verdict-only filter and 0 by Phase 9B in a separate adversarial case. |
| First clarification | With shared width first in a flat field list, both candidates remain. The ranked first question asks revision and leaves one for the observed revision B. Five more observations are still required to establish fit. |

The evaluation is a small synthetic regression set. It establishes neither real catalogue coverage nor an estimate of field accuracy.

## CatalogAI migration review

The pending SQL retains account ownership through a required `auth.users` foreign key, an `auth.uid()` default and an owner-scoped lookup index. RLS limits reads and inserts to the authenticated permanent owner. Column-level grants prevent clients from assigning IDs or owners directly. Public, anonymous and service-role grants are revoked. There is no update, delete or publication grant. The owner-scoped unique index protects normalized manufacturer, model and part identity across concurrent inserts. The review added database checks for nonblank identity fields, flat string attributes and well-formed original rows. Two isolated PostgreSQL replays checked grants, duplicates, malformed inputs and cross-account access.

On 5 December 2026, the reviewed `20261205090000_catalogai_private_imports.sql` migration was applied to `partlink-ai-dev` (`zfbetdpwvkszwslmcrgp`). Its SHA-256 was `09a951417fa6b16c0af719af648f9815469d4830868f99bb34c05ed435a61fd5`. The credentialed Session Pooler dry run found that file alone and listed zero seeds or roles. The CLI and the dashboard independently confirmed exactly five applied migrations. The four earlier migrations were skipped. [Supabase migration history](https://supabase.com/dashboard/project/zfbetdpwvkszwslmcrgp/database/migrations)

```powershell
powershell -NoProfile -File scripts/dry-run-catalogai-migration.ps1 -CheckFiles
powershell -NoProfile -File scripts/dry-run-catalogai-migration.ps1
```

The first command still verifies the reviewed checksums offline. The credentialed command is the historical pre-apply check. It expects CatalogAI to be absent from hosted history and stops now that the migration is applied. The runner reads the CLI JSON response and uses the existing Session Pooler, TLS certificate and masked password prompt. The one-time apply required the exact raw file checksum and a successful credentialed dry run.

Hosted checks confirmed the two RLS policies, restricted grants, ownership foreign key and three indexes. Two controlled account identities exercised owner imports and cross-account denial in a rollback-only transaction. Nested attributes, non-string provenance, normalized duplicates and publication attempts were rejected. An independent query confirmed zero temporary users and imports after rollback. No Auth credentials were generated. Anonymous HTTP requests to private imports and workspace records returned `401` with SQLSTATE `42501`. The public catalogue release endpoint returned `200`. Hosted Auth settings reported email and Google enabled.

PartVision found all three controlled listings using rows returned by hosted PostgreSQL. PartGraph reproduced conditional, confirmed, mismatched, conflicting and absent evidence with the synthetic evidence fixture. The local Chromium UI tests for the private import and repair journeys passed using the local Auth and data fixture. This checkpoint did not run an authenticated production browser session for the undeployed branch.

## Phase 9C checkpoint

The hosted private catalogue schema is ready for the supplier collaboration phase. Start with a consented supplier or technician pilot and retain source permissions and account ownership for each record. Keep independently reviewed compatibility evidence separate from commercial claims. Phase 9B remains on its development branch. The catalogue and supplier verification data used in this checkpoint were synthetic.
