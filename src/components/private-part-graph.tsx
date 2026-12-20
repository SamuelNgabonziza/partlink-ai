"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { Json } from "../database/database.generated";
import { rightsLabels } from "../catalogue/import-contract";
import type { PrivatePartSummary } from "../catalogue/private-reader";
import type { ImportEvidence } from "../catalogue/import-evidence";
import type { Configuration } from "../catalogue/types";
import { createPartGraph, explainConstraints, nextStep } from "../compatibility/part-graph";
import { evaluateDemoFit, verdictLabels } from "../workflow/repair";
import { demoHandoffLink } from "../workflow/demo-handoff";
import { marketplacePartLink } from "../supplier/marketplace";
import { Panel } from "./ui";
import { PartGraphQuestions } from "./part-graph-questions";

export function PrivatePartGraph({ record, evidence, asOf, evidenceUnavailable, canSource }: {
  record: PrivatePartSummary & { original: Json };
  evidence: ImportEvidence | null;
  asOf: string;
  evidenceUnavailable: boolean;
  canSource: boolean;
}) {
  const [configuration, setConfiguration] = useState<Configuration>({});
  const [checked, setChecked] = useState(false);
  const [partId, selectPart] = useState(evidence?.partId);
  const [skipped, setSkipped] = useState<string[]>([]);
  const engine = useMemo(() => evidence && createPartGraph(evidence.catalogue, { asOf, audience: "public" }), [evidence, asOf]);
  const graph = evidence && engine && partId ? engine.assess({ modelId: evidence.modelId, partId, configuration }, evidence.componentId, skipped) : null;
  const result = checked ? graph?.decision : null;
  const labelFor = (id: string) => evidence?.fields.find(field => field.id === id)?.label ?? id;
  const describe = (id: string, value: string) => labelFor(id) + " " + value;
  const synthetic = record.rights === "synthetic";
  const sourcing = new URLSearchParams({ new: "1", record: record.id });
  if (partId) sourcing.set("candidate", partId);
  for (const [field, value] of Object.entries(configuration)) if (value) sourcing.set("observation-" + field, value);
  return <>
    <header><h1>PartGraph · Private part check</h1><p>{record.partNumber} · {record.model}</p></header>
    <div className="grid two">
      <Panel title="Imported listing" description={synthetic ? "Synthetic demonstration. Keep this example out of real purchasing decisions." :
        "Private supplier or technician data. Listing claims describe the source and do not establish fit."}>
        <dl className="catalogue-original">
          <div><dt>Manufacturer</dt><dd>{record.manufacturer}</dd></div>
          <div><dt>Category</dt><dd>{record.category}</dd></div>
          <div><dt>Source</dt><dd>{record.source}</dd></div>
          <div><dt>Permission recorded</dt><dd>{rightsLabels[record.rights]}</dd></div>
          {record.sourceReference && <div><dt>Source reference</dt><dd>{record.sourceReference}</dd></div>}
          {record.price && <div><dt>Reported price</dt><dd>{record.currency} {record.price}</dd></div>}
          {record.availability && <div><dt>Reported availability</dt><dd>{record.availability}</dd></div>}
          {Object.entries(record.attributes).map(([field, value]) => <div key={field}><dt>Listed {field}</dt><dd>{value}</dd></div>)}
        </dl>
        <details className="disclosure"><summary>Original source row</summary><pre>{JSON.stringify(record.original, null, 2)}</pre></details>
      </Panel>
      <Panel title="Compatibility evidence" description="Use observed device details. The form leaves imported specification claims unselected.">
        {!evidence ? <div className="verdict-hero insufficient-information" role="status">
          <strong>Insufficient information</strong><p>{evidenceUnavailable ? "The reviewed catalogue could not be checked. Try again later." :
            "No independently reviewed evidence matched this exact manufacturer, model, category and part number. Check the identifiers or obtain independent documentation."}</p>
        </div> : <form className="stack" onSubmit={event => { event.preventDefault(); setChecked(true); }}>
          {graph?.relationships.part && <p>Checking <strong>{graph.relationships.part.partNumber}</strong></p>}
          <PartGraphQuestions fields={evidence.fields} question={graph?.question} configuration={configuration}
            change={(id, value) => setConfiguration(previous => ({ ...previous, [id]: value }))}
            skip={id => setSkipped(previous => [...previous, id])} />
          <button className="button primary">Check compatibility</button>
          {result && <div className="stack">
            <div className={"verdict-hero " + result.verdict} role="status">
              <strong>{verdictLabels[result.verdict]}</strong><p>{result.explanation}</p>
            </div>
            {result.missingFields.length > 0 && <p>Still needed {result.missingFields.map(labelFor).join(", ")}.</p>}
            {graph?.constraints.matched.length ? <p><strong>Matches reviewed constraints</strong>{" "}
              {graph.constraints.matched.map(item => describe(item.fieldId, item.value)).join(", ")}.</p> : null}
            {graph?.constraints.conflicting.length ? <p><strong>Conflicting constraints</strong>{" "}
              {graph.constraints.conflicting.map(item => describe(item.fieldId, item.value)).join(", ")}.</p> : null}
            <p><strong>Next action</strong> {nextStep[result.verdict]}</p>
            {result.evidence.length > 0 && <details className="disclosure"><summary>{synthetic ? "Synthetic evidence" : "Reviewed evidence"}</summary>
              <ul className="item-list">{result.evidence.flatMap(item => item.citations.map((citation, i) =>
                <li key={item.assertionId + "-" + i}><span><strong>{citation.source.title}</strong>
                  <small>{citation.locator} · {item.disposition} · reviewed {item.verifiedOn}</small></span>
                  <a href={/^https:\/\//i.test(citation.source.url) ? citation.source.url : undefined} rel="noreferrer" target="_blank">Read source</a>
                </li>))}
              </ul>
            </details>}
            {graph?.alternatives.length ? <details className="disclosure"><summary>Other evidence-backed candidates</summary>
              <ul className="item-list">{graph.alternatives.map(({ part, fit }) => {
                const satisfied = explainConstraints(fit, configuration).matched;
                return <li key={part.id}><span><strong>{part.partNumber}</strong><small>Same model and component</small>
                  {satisfied.length > 0 && <small>Matches {satisfied.map(item => describe(item.fieldId, item.value)).join(", ")}</small>}
                  <small>{fit.missingFields.length ? "Verify " + fit.missingFields.map(labelFor).join(", ") : "Documented fit"}</small>
                  <small>{fit.evidence.flatMap(item => item.citations.map(citation => citation.locator)).join(", ")}</small></span>
                  <button type="button" className="button secondary" onClick={() => { selectPart(part.id); setSkipped([]); }}>Review {part.partNumber}</button>
                </li>;
              })}</ul>
            </details> : null}
            {synthetic && evidence && result.verdict === "documented-compatible" &&
              evaluateDemoFit({ modelId: result.modelId, partId: result.partId, configuration }).verdict === "documented-compatible" &&
              <Link className="button secondary" href={demoHandoffLink(result.modelId, result.partId, configuration)} prefetch={false}>
                Compare simulated offers in PartRadar
              </Link>}
          </div>}
        </form>}
      </Panel>
    </div>
    {record.rights === "original" && <div><Link href={marketplacePartLink({ manufacturer: record.manufacturer, model: record.model,
      category: record.category, part: graph?.relationships.part?.partNumber ?? record.partNumber })} prefetch={false}>Find published offers for this part</Link></div>}
    {canSource && <div><Link className="button secondary" prefetch={false} href={"/account/sourcing?" + sourcing}>Create supplier request</Link></div>}
  </>;
}
