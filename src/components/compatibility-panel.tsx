"use client";

import { ArrowRight, Box, CircleAlert, FileText, GitFork, Laptop, ListChecks } from "lucide-react";
import type { CompatibilityResult } from "../compatibility/engine.ts";
import { catalogue, describeModel, evaluateDemoFit, verdictLabels } from "../workflow/repair.ts";
import type { RepairDraft } from "../workflow/repair.ts";
import { Empty, Panel } from "./ui";

export function CompatibilityPanel({ draft, suggestedPartIds = [], change, checked, onCheck, onNext }: {
  draft: RepairDraft;
  suggestedPartIds?: string[];
  change: (patch: Partial<RepairDraft>) => void;
  checked: boolean;
  onCheck: () => void;
  onNext: () => void;
}) {
  const model = catalogue.models.find(item => item.id === draft.modelId);
  const manufacturer = catalogue.families.find(family => family.id === model?.familyId)?.manufacturerId;
  const parts = catalogue.parts.filter(part => part.componentId === draft.componentId && part.manufacturerId === manufacturer);
  const selected = parts.find(part => part.id === draft.partId);
  const relevant = new Set(catalogue.assertions.filter(assertion => assertion.partId === selected?.id)
    .flatMap(assertion => catalogue.variants.find(variant =>
      variant.id === assertion.variantId && variant.modelId === draft.modelId)?.conditions.map(condition => condition.fieldId) ?? []));
  const questions = model?.fields.filter(field => relevant.has(field.id)) ?? [];
  const result = checked ? evaluateDemoFit(draft) : null;
  const component = catalogue.components.find(item => item.id === draft.componentId);
  const labels = Object.fromEntries(model?.fields.map(field => [field.id, field.label]) ?? []);
  const suggestions = parts.filter(part => suggestedPartIds.includes(part.id));
  const alternatives = result ? parts.filter(part => part.id !== selected?.id).flatMap(part => {
    const fit = evaluateDemoFit({ ...draft, partId: part.id });
    return fit.verdict === "documented-compatible" || fit.verdict === "conditional-compatibility" ? [{ part, fit }] : [];
  }) : [];

  function edit(patch: Partial<RepairDraft>) {
    change({ ...patch, enquiry: "" });
  }

  return <>
    <div className="context-strip">
      <div><Laptop size={22} aria-hidden /><span><small>Confirmed device</small><strong>{describeModel(draft.modelId)}</strong></span></div>
      <div><Box size={22} aria-hidden /><span><small>Selected component</small><strong>{component?.name ?? "Unlisted component"}</strong>
        {selected && <small translate="no">{selected.partNumber}</small>}</span></div>
      <code translate="no">{catalogue.revisionId}</code>
    </div>
    <div className="grid compatibility-grid">
    <Panel title="Required configuration" icon={ListChecks} description={"Confirmed device: " + describeModel(draft.modelId)}>
      <form className="stack" onSubmit={event => { event.preventDefault(); onCheck(); }}>
        {(draft.enquiry || draft.offers.length > 0 || draft.quote.unitCost) &&
          <p className="hint">Changing the part or configuration clears its linked enquiry and costing inputs.</p>}
        <label>Component
          <select value={draft.componentId} onChange={event => edit({ componentId: event.target.value, partId: "", configuration: {} })}>
            {catalogue.components.map(component => <option key={component.id} value={component.id}>{component.name}</option>)}
          </select>
        </label>
        <label>Candidate part
          <select value={draft.partId} onChange={event => edit({ partId: event.target.value, configuration: {} })}>
            <option value="">Unknown or unlisted part</option>
            {parts.map(part => <option value={part.id} key={part.id}>{part.partNumber} · {part.name}</option>)}
          </select>
        </label>
        {suggestions.length > 0 && <p className="hint">Label suggestions: {suggestions.map(part => part.partNumber).join(", ")}. Match the printed part number before selecting it.</p>}
        {questions.map(field => <label key={field.id}>{field.label}
          <select value={draft.configuration[field.id] ?? ""}
            onChange={event => edit({ configuration: { ...draft.configuration, [field.id]: event.target.value || null } })}>
            <option value="">I don’t know yet</option>
            {field.values.map(value => <option value={value} key={value}>{value === "us" || value === "uk" ? value.toUpperCase() : value}</option>)}
          </select>
        </label>)}
        <button className="button primary">Check compatibility</button>
      </form>
    </Panel>
    <Panel title="Compatibility result" icon={GitFork} className="fit-panel" description={"PartGraph · Synthetic catalogue · " + catalogue.revisionId}>
      {!result ? <Empty>Choose a part and check fit. You can leave a configuration field unknown.</Empty> : <>
        <Result result={result} labels={labels} configuration={draft.configuration} />
        <button className="button primary" onClick={onNext}>Continue to supplier enquiry <ArrowRight size={17} aria-hidden /></button>
      </>}
    </Panel>
    </div>
    {alternatives.length > 0 && <Panel title="Evidence-supported alternatives" icon={Box}
      description="Each option uses the selected device and your current configuration.">
      <ul className="item-list">{alternatives.map(({ part, fit }) => <li key={part.id}>
        <span><strong translate="no">{part.partNumber}</strong><small>{part.name} · {fit.verdict === "documented-compatible" ? "Documented in this fixture" :
          "Check " + fit.missingFields.map(field => labels[field] ?? field).join(", ")}</small></span>
        <button className="button secondary" onClick={() => edit({ partId: part.id })}>Review {part.partNumber}</button>
      </li>)}</ul>
    </Panel>}
  </>;
}

const evidenceDisposition = {
  supports: "Supports this configuration", opposes: "Rules out this configuration",
  pending: "Needs configuration", "outside-scope": "Different configuration scope",
};

function Result({ result, labels, configuration }: {
  result: CompatibilityResult; labels: Record<string, string>; configuration: RepairDraft["configuration"];
}) {
  const conflicts = [...new Set(result.evidence.flatMap(item => item.contradictedFields))];
  return <div className="stack result">
    <div className={"verdict-hero " + result.verdict} role="status">
      <span className={"verdict " + result.verdict}>{verdictLabels[result.verdict]}</span>
      <p>{result.explanation}</p>
    </div>
    {result.missingFields.length > 0 && <p><strong>Still needed:</strong> {result.missingFields.map(id => labels[id] ?? id).join(", ")}</p>}
    {conflicts.length > 0 && <p className="fit-caution"><CircleAlert size={17} aria-hidden />
      <span><strong>Configuration differs:</strong> {conflicts.map(id => (labels[id] ?? id) + (configuration[id] ? " (entered " + configuration[id] + ")" : "")).join(", ")}.</span></p>}
    {result.evidence.length > 0 && <details>
      <summary>View evidence references</summary>
      <table className="data-table">
        <caption className="sr-only">Synthetic compatibility evidence</caption>
        <thead><tr><th scope="col">Source</th><th scope="col">Scope</th></tr></thead>
        <tbody>{result.evidence.map(item => <tr key={item.assertionId}>
          <td>{item.citations.map(citation => <div key={citation.locator}>
            <a target="_blank" rel="noreferrer" href="/demo-evidence.txt"><FileText size={13} aria-hidden />{citation.source.title} · {citation.locator}</a>
            <small>Fixture reviewed {item.verifiedOn}</small>
          </div>)}</td>
          <td><strong>{evidenceDisposition[item.disposition]}</strong>
            {item.conditions.map(field => <small key={field.fieldId}>{labels[field.fieldId] ?? field.fieldId}: evidence requires {field.value} · entered {configuration[field.fieldId] || "unknown"}</small>)}</td>
        </tr>)}</tbody>
      </table>
    </details>}
    <p className="hint">Simulated evidence only. This does not establish fit, condition or availability for any real part.</p>
  </div>;
}
