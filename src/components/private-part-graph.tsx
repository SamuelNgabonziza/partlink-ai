"use client";

import { useState } from "react";
import type { Json } from "../database/database.generated";
import { rightsLabels } from "../catalogue/import-contract";
import type { PrivatePartSummary } from "../catalogue/private-reader";
import { evaluateImportedFit, type ImportEvidence } from "../catalogue/import-evidence";
import type { Configuration } from "../catalogue/types";
import { verdictLabels } from "../workflow/repair";
import { Panel } from "./ui";

export function PrivatePartGraph({ record, evidence, asOf, evidenceUnavailable }: {
  record: PrivatePartSummary & { original: Json };
  evidence: ImportEvidence | null;
  asOf: string;
  evidenceUnavailable: boolean;
}) {
  const [configuration, setConfiguration] = useState<Configuration>({});
  const [checked, setChecked] = useState(false);
  const result = evidence && checked ? evaluateImportedFit(evidence, configuration, asOf) : null;
  const labelFor = (id: string) => evidence?.fields.find(field => field.id === id)?.label ?? id;
  const synthetic = record.rights === "synthetic";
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
            "No independently reviewed evidence matched this exact manufacturer, model, category and part number."}</p>
        </div> : <form className="stack" onSubmit={event => { event.preventDefault(); setChecked(true); }}>
          {evidence.fields.map(field => <label key={field.id}>{field.label}
            <select value={configuration[field.id] ?? ""} onChange={event => {
              setConfiguration(previous => ({ ...previous, [field.id]: event.target.value || null }));
              setChecked(false);
            }}><option value="">Unknown</option>
              {field.values.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>)}
          <button className="button primary">Check compatibility</button>
          {result && <div className="stack">
            <div className={"verdict-hero " + result.verdict} role="status">
              <strong>{verdictLabels[result.verdict]}</strong><p>{result.explanation}</p>
            </div>
            {result.missingFields.length > 0 && <p>Still needed {result.missingFields.map(labelFor).join(", ")}.</p>}
            {result.evidence.length > 0 && <details className="disclosure" open><summary>{synthetic ? "Synthetic evidence" : "Reviewed evidence"}</summary>
              <ul className="item-list">{result.evidence.flatMap(item => item.citations.map((citation, i) =>
                <li key={item.assertionId + "-" + i}><span><strong>{citation.source.title}</strong>
                  <small>{citation.locator} · {item.disposition} · reviewed {item.verifiedOn}</small></span>
                  <a href={synthetic ? "/demo-evidence.txt" : citation.source.url} rel="noreferrer" target="_blank">Read source</a>
                </li>))}
              </ul>
            </details>}
          </div>}
        </form>}
      </Panel>
    </div>
  </>;
}
