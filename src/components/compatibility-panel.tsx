"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Box, CircleAlert, FileText, GitFork, Laptop, ListChecks } from "lucide-react";
import type { CompatibilityResult } from "../compatibility/engine.ts";
import { explainConstraints, nextStep } from "../compatibility/part-graph.ts";
import { workspaceGraph } from "../catalogue/workspace-catalogue";
import { useWorkspaceCatalogue } from "./workspace-catalogue";
import type { RepairDraft } from "../workflow/repair.ts";
import { Empty, Panel } from "./ui";
import { PartGraphQuestions } from "./part-graph-questions";
import { partSignal } from "../workflow/part-adapt";
import type { Feedback, RankingPreferences } from "../workflow/part-adapt";

export function CompatibilityPanel({ draft, suggestedPartIds = [], change, checked, onCheck, onNext, ranking, onFeedback }: {
  draft: RepairDraft;
  suggestedPartIds?: string[];
  change: (patch: Partial<RepairDraft>, reassess?: boolean) => void;
  checked: boolean;
  onCheck: () => void;
  onNext: () => void;
  ranking?: RankingPreferences | undefined;
  onFeedback?: ((event: Feedback) => void) | undefined;
}) {
  const context = useWorkspaceCatalogue();
  const { catalogue } = context;
  const engine = useMemo(() => workspaceGraph(context), [context]);
  const model = catalogue.models.find(item => item.id === draft.modelId);
  const manufacturer = catalogue.families.find(family => family.id === model?.familyId)?.manufacturerId;
  const parts = catalogue.parts.filter(part => part.componentId === draft.componentId && part.manufacturerId === manufacturer);
  const scope = [draft.modelId, draft.componentId, draft.partId].join("/");
  const [skips, setSkips] = useState<{ scope: string; fields: string[] }>({ scope: "", fields: [] });
  const score = (id: string) => partSignal(ranking, draft.modelId, id);
  const graph = engine.assess(draft, draft.componentId, skips.scope === scope ? skips.fields : [], ranking?.enabled ? {
    part: id => score(id).score,
    question: id => Boolean(ranking.feedback?.some(row => row.kind === "question" && row.id === id && row.model === draft.modelId)),
  } : undefined);
  const questions = graph.fields.filter(field => graph.relevant.includes(field.id) || draft.configuration[field.id] != null);
  const result = checked ? graph.decision : null;
  const labels = Object.fromEntries(model?.fields.map(field => [field.id, field.label]) ?? []);
  const suggestions = parts.filter(part => suggestedPartIds.includes(part.id));
  const alternatives = result ? graph.alternatives : [];
  const component = catalogue.components.find(item => item.id === draft.componentId);
  const selected = parts.find(part => part.id === draft.partId);

  function edit(patch: Partial<RepairDraft>) {
    change({ ...patch, enquiry: "" });
  }

  return <>
    <section className="fit-context" aria-label="Compatibility scope">
      <div><Laptop size={21} aria-hidden /><span><small>Device selection</small><strong>{model?.name ?? "Unlisted model"}</strong></span></div>
      <div><Box size={21} aria-hidden /><span><small>{component?.name ?? "Replacement component"}</small>
        <strong translate="no">{selected ? selected.partNumber + " · " + selected.name : "Part identifier unconfirmed"}</strong></span></div>
    </section>
    <div className="grid compatibility-grid">
    <Panel title="Choose a replacement" icon={ListChecks} description="Use the part number printed on the original part if you have it.">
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
        <PartGraphQuestions fields={questions} question={graph.question} configuration={draft.configuration}
          change={(id, value) => {
            if (value) onFeedback?.({ kind: "question", id, model: draft.modelId });
            change({ configuration: { ...draft.configuration, [id]: value } }, checked);
          }}
          skip={id => setSkips(previous => ({ scope, fields: [...(previous.scope === scope ? previous.fields : []), id] }))} />
        {graph.question?.personalized && <p className="hint">Previously answered for this model. Other equally useful questions remain available.</p>}
        <button className={result ? "button secondary" : "button primary"}>Check compatibility</button>
      </form>
    </Panel>
    <Panel title="Fit check" icon={GitFork} className="fit-panel">
      {!result ? <Empty>Choose a part and check fit. You can leave a configuration field unknown.</Empty> : <>
        <Result result={result} labels={labels} configuration={draft.configuration} />
        {ranking?.enabled && draft.partId && <details className="disclosure"><summary>PartAdapt feedback</summary>
          <div className="actions">
            <button type="button" className="button quiet" onClick={() => onFeedback?.({ kind: "identifier", id: draft.partId, model: draft.modelId })}>Confirm printed part identifier</button>
            <button type="button" className="button quiet" onClick={() => onFeedback?.({ kind: "rejected", id: draft.partId, model: draft.modelId })}>Rank this part lower</button>
          </div>
        </details>}
        {result.verdict !== "documented-mismatch" && result.verdict !== "conflicting-evidence" &&
          <button className="button primary" onClick={() => {
            if (result.verdict === "documented-compatible") onFeedback?.({ kind: "selected", id: draft.partId, model: draft.modelId });
            onNext();
          }}>Continue to supplier enquiry <ArrowRight size={17} aria-hidden /></button>}
      </>}
    </Panel>
    </div>
    {alternatives.length > 0 && <details className="disclosure"><summary>See other parts with documented evidence</summary>
      <Panel title="Other replacements" icon={Box}>
      <ul className="item-list">{alternatives.map(({ part, fit }) => {
        const constraints = explainConstraints(fit, draft.configuration);
        return <li key={part.id}>
          <span><strong translate="no">{part.partNumber}</strong><small>{part.name} · Same model and component</small>
            <small>{fit.verdict === "documented-compatible" ? "Documented fit in this fixture" :
              "Verify " + fit.missingFields.map(field => labels[field] ?? field).join(", ")}</small>
            {constraints.matched.length > 0 && <small>Matches {constraints.matched.map(item => labels[item.fieldId] + " " + item.value).join(", ")}</small>}
            {score(part.id).reason && <small>{score(part.id).reason}</small>}
            <small>{fit.evidence.flatMap(item => item.citations.map(citation => citation.locator)).join(", ")}</small></span>
          <button className="button secondary" onClick={() => change({ partId: part.id }, true)}>Review {part.partNumber}</button>
        </li>;
      })}</ul>
    </Panel></details>}
  </>;
}

const evidenceDisposition = {
  supports: "Supports this configuration", opposes: "Rules out this configuration",
  pending: "Needs configuration", "outside-scope": "Different configuration scope",
};

const resultLabels: Record<CompatibilityResult["verdict"], string> = {
  "documented-compatible": "Fits the selected configuration",
  "conditional-compatibility": "Check a few details first",
  "documented-mismatch": "Does not fit",
  "insufficient-information": "Not enough evidence to confirm fit",
  "conflicting-evidence": "The evidence disagrees",
  "unsupported-device": "Device outside the reviewed catalogue",
};

function Result({ result, labels, configuration }: {
  result: CompatibilityResult; labels: Record<string, string>; configuration: RepairDraft["configuration"];
}) {
  const { catalogue, status } = useWorkspaceCatalogue();
  const { matched, conflicting } = explainConstraints(result, configuration);
  const describe = (id: string, value: string) => (labels[id] ?? id) + " " + value;
  const [filter, setFilter] = useState("");
  const citations = result.evidence.flatMap(item => item.citations);
  const sources = new Set(citations.map(citation => citation.source.id)).size;
  const revision = catalogue.revisions.find(value => value.id === catalogue.revisionId);
  const available = Object.entries(evidenceDisposition).filter(([key]) => result.evidence.some(item => item.disposition === key));
  const filterInScope = available.some(([key]) => key === filter) ? filter : "";
  const shown = result.evidence.filter(item => !filterInScope || item.disposition === filterInScope);
  return <div className="stack result">
    <div className={"verdict-hero " + result.verdict} role="status">
      <strong className={"verdict " + result.verdict}>{resultLabels[result.verdict]}</strong>
      <p>{result.explanation}</p>
    </div>
    <dl className="evidence-metrics">
      <div><dt>Reviewed sources</dt><dd>{sources}</dd></div>
      <div><dt>Matching constraints</dt><dd>{matched.length}</dd></div>
      <div><dt>Missing details</dt><dd>{result.missingFields.length}</dd></div>
    </dl>
    {result.missingFields.length > 0 && <p><strong>Still needed:</strong> {result.missingFields.map(id => labels[id] ?? id).join(", ")}</p>}
    {matched.length > 0 && <p><strong>Matches reviewed constraints</strong> {matched.map(item => describe(item.fieldId, item.value)).join(", ")}.</p>}
    {conflicting.length > 0 && <p className="fit-caution"><CircleAlert size={17} aria-hidden />
      <span><strong>Conflicting constraints</strong> {conflicting.map(item => describe(item.fieldId, item.value)).join(", ")}.</span></p>}
    <p><strong>Next action</strong> {nextStep[result.verdict]}</p>
    {result.evidence.length > 0 && <details className="disclosure">
      <summary>View evidence references</summary>
      <p className="hint">Catalogue revision <code translate="no">{catalogue.revisionId}</code>{revision && <> · {revision.date}</>}</p>
      {available.length > 1 && <label>Filter evidence by relevance
        <select value={filterInScope} onChange={event => setFilter(event.target.value)}>
          <option value="">All evidence</option>
          {available.map(([key, description]) => <option key={key} value={key}>{description}</option>)}
        </select>
      </label>}
      <table className="data-table">
        <caption className="sr-only">Compatibility evidence</caption>
        <thead><tr><th scope="col">Source</th><th scope="col">Scope</th></tr></thead>
        <tbody>{shown.map(item => <tr key={item.assertionId}>
          <td>{item.citations.map(citation => <div key={citation.source.id + "/" + citation.locator}>
            {status !== "fixture" && /^https:\/\//i.test(citation.source.url)
              ? <a target="_blank" rel="noreferrer" href={citation.source.url}><FileText size={13} aria-hidden />{citation.source.title} · {citation.locator}</a>
              : <strong>{citation.source.title} · {citation.locator}</strong>}
            <small>{citation.source.publisher} · {citation.source.edition}</small>
            <small>Reviewed {item.verifiedOn}</small>
          </div>)}</td>
          <td><strong>{evidenceDisposition[item.disposition]}</strong>
            {item.conditions.map(field => <small key={field.fieldId}>{labels[field.fieldId] ?? field.fieldId}: evidence requires {field.value} · entered {configuration[field.fieldId] || "unknown"}</small>)}</td>
        </tr>)}</tbody>
      </table>
    </details>}
    {status === "fixture" && <p className="hint">Simulated evidence only. This does not establish fit, condition or availability for any real part.</p>}
  </div>;
}
