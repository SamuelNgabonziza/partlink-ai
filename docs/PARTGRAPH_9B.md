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

The hosted migration history for `zfbetdpwvkszwslmcrgp` contains `20261128191441`, `20261128191444`, `20261128191446` and `20261129144446`. `20261205090000_catalogai_private_imports.sql` is pending. Its reviewed SHA-256 is `09a951417fa6b16c0af719af648f9815469d4830868f99bb34c05ed435a61fd5`.

```powershell
powershell -NoProfile -File scripts/dry-run-catalogai-migration.ps1 -CheckFiles
powershell -NoProfile -File scripts/dry-run-catalogai-migration.ps1
```

The first command verifies the reviewed checksums offline. The second uses the existing Session Pooler and TLS certificate, prompts for the database password with masked input, checks the remote history, then runs `db push --skip-vault --dry-run`. It must report the sole pending CatalogAI migration. The offline check passed. The credentialed dry run awaits a secure local password entry. Hosted application requires separate approval for this exact checksum after the dry run succeeds. [Supabase migration history](https://supabase.com/dashboard/project/zfbetdpwvkszwslmcrgp/database/migrations)
