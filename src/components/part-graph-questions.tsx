"use client";

import type { Configuration, ConfigurationField } from "../catalogue/types";
import type { RankedQuestion } from "../compatibility/part-graph";

function Field({ field, configuration, change }: {
  field: ConfigurationField; configuration: Configuration; change: (id: string, value: string | null) => void;
}) {
  return <label>{field.label}
    <select value={configuration[field.id] ?? ""} onChange={event => change(field.id, event.target.value || null)}>
      <option value="">I don’t know yet</option>
      {field.values.map(value => <option value={value} key={value}>{value === "us" || value === "uk" ? value.toUpperCase() : value}</option>)}
    </select>
  </label>;
}

export function PartGraphQuestions({ fields, question, configuration, change, skip }: {
  fields: readonly ConfigurationField[]; question?: RankedQuestion | undefined; configuration: Configuration;
  change: (id: string, value: string | null) => void; skip: (id: string) => void;
}) {
  const answered = fields.filter(field => configuration[field.id] != null);
  const remaining = fields.filter(field => configuration[field.id] == null && field.id !== question?.field.id);
  return <>
    {question && <section className="graph-question stack" aria-label="Next configuration question">
      <strong>Next detail to check</strong>
      <Field field={question.field} configuration={configuration} change={change} />
      <p className="hint">{question.distinguishes > 0 ? "This detail helps distinguish the replacements still under review." :
        "The evidence needs this detail to narrow the fit assessment."}</p>
      <button type="button" className="button quiet" onClick={() => skip(question.field.id)}>Skip this detail for now</button>
    </section>}
    {answered.length === 1 && <Field field={answered[0]!} configuration={configuration} change={change} />}
    {answered.length > 1 && <details className="disclosure"><summary>Review confirmed device details ({answered.length})</summary>
      <div className="stack">{answered.map(field => <Field key={field.id} field={field} configuration={configuration} change={change} />)}</div>
    </details>}
    {remaining.length > 0 && <details className="disclosure"><summary>Other device details</summary>
      <div className="stack">{remaining.map(field => <Field key={field.id} field={field} configuration={configuration} change={change} />)}</div>
    </details>}
  </>;
}
