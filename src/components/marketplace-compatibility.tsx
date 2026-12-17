"use client";

import { useState } from "react";
import { evaluateImportedFit, type ImportEvidence } from "../catalogue/import-evidence";
import type { Configuration } from "../catalogue/types";
import { verdictLabels } from "../workflow/repair";

export function MarketplaceCompatibility({ evidence, asOf }: { evidence: ImportEvidence; asOf: string }) {
  const [configuration, setConfiguration] = useState<Configuration>({});
  const [checked, setChecked] = useState(false);
  const result = checked ? evaluateImportedFit(evidence, configuration, asOf) : null;
  return <form className="stack" onSubmit={event => { event.preventDefault(); setChecked(true); }}>
    <p>PartGraph found independently reviewed records for this identity. Use details observed on your device.</p>
    {evidence.fields.map(field => <label key={field.id}>{field.label}
      <select value={configuration[field.id] ?? ""} onChange={event => {
        setChecked(false);
        setConfiguration(previous => ({ ...previous, [field.id]: event.target.value || null }));
      }}>
        <option value="">Unknown</option>
        {field.values.map(value => <option key={value}>{value}</option>)}
      </select>
    </label>)}
    <button className="button secondary">Check independent evidence</button>
    {result && <div className={"verdict-hero " + result.verdict} role="status">
      <strong>{result.verdict === "documented-compatible" ? "Independently verified for the selected configuration" : verdictLabels[result.verdict]}</strong>
      <p>{result.explanation}</p>
      {result.evidence.length > 0 && <details className="disclosure"><summary>Reviewed sources</summary>
        <ul>{result.evidence.flatMap(item => item.citations.map((citation, index) => <li key={item.assertionId + "-" + index}>
          <a href={citation.source.url} rel="noreferrer" target="_blank">{citation.source.title}</a>
          {" · "}{citation.locator}{" · Reviewed "}{item.verifiedOn}
        </li>))}</ul>
      </details>}
    </div>}
  </form>;
}
