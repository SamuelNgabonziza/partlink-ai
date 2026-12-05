import type { Catalogue, Condition, ConfigurationField, ManufacturerPart } from "../catalogue/types.ts";
import { createCompatibilityEngine } from "./engine.ts";
import type { CompatibilityQuery, CompatibilityResult, EvaluationPolicy } from "./engine.ts";

export function recommendable(result: CompatibilityResult) {
  return (result.verdict === "documented-compatible" || result.verdict === "conditional-compatibility") &&
    !result.evidence.some(item => item.disposition === "opposes");
}

export function explainConstraints(result: CompatibilityResult, configuration: CompatibilityQuery["configuration"]) {
  const matched = new Map<string, Condition>();
  const conflicting = new Map<string, Condition>();
  for (const item of result.evidence) {
    for (const condition of item.conditions) {
      const key = condition.fieldId + ":" + condition.value;
      if ((item.disposition === "supports" || item.disposition === "pending" && item.effect === "compatible") &&
          configuration?.[condition.fieldId] === condition.value) matched.set(key, condition);
      if (item.disposition === "opposes" && (item.contradictedFields.includes(condition.fieldId) ||
          item.effect === "mismatch" && configuration?.[condition.fieldId] === condition.value)) conflicting.set(key, condition);
    }
  }
  return { matched: [...matched.values()], conflicting: [...conflicting.values()] };
}

export const nextStep: Record<CompatibilityResult["verdict"], string> = {
  "documented-compatible": "Compare offers for the exact part and keep the evidence with your decision.",
  "conditional-compatibility": "Confirm the missing details on the device or its documentation before relying on this fit.",
  "documented-mismatch": "Set this part aside. Review a different replacement for the observed configuration.",
  "insufficient-information": "Verify the identifiers or obtain independent documentation before choosing a replacement.",
  "conflicting-evidence": "Pause sourcing this part and reconcile the cited records.",
  "unsupported-device": "Confirm the model and look for a reviewed catalogue entry.",
};

type Candidate = { part: ManufacturerPart; fit: CompatibilityResult };
export type RankedQuestion = { field: ConfigurationField; distinguishes: number; personalized?: boolean | undefined };
export type ReviewOrder = {
  part?: (id: string) => number;
  question?: (id: string) => boolean;
};

function separation(signatures: readonly string[]) {
  const groups = new Map<string, number>();
  for (const signature of signatures) groups.set(signature, (groups.get(signature) ?? 0) + 1);
  return 1 - [...groups.values()].reduce((sum, count) => sum + (count / signatures.length) ** 2, 0);
}

export function createPartGraph(catalogue: Catalogue, policy: EvaluationPolicy) {
  const engine = createCompatibilityEngine(catalogue, policy);
  const models = new Map(catalogue.models.map(item => [item.id, item]));
  const families = new Map(catalogue.families.map(item => [item.id, item]));
  const variants = new Map(catalogue.variants.map(item => [item.id, item.modelId]));
  const related = new Map<string, Map<string, ManufacturerPart>>();
  const byPart = new Map(catalogue.parts.map(part => [part.id, part]));
  for (const assertion of catalogue.assertions) {
    const modelId = variants.get(assertion.variantId)!;
    const part = byPart.get(assertion.partId)!;
    const key = modelId + "/" + part.componentId;
    const peers = related.get(key) ?? new Map<string, ManufacturerPart>();
    peers.set(part.id, part);
    related.set(key, peers);
  }

  function assess(query: CompatibilityQuery, componentId: string, skipped: readonly string[] = [], order?: ReviewOrder) {
    const decision = engine.evaluate(query);
    const model = models.get(query.modelId);
    const manufacturer = model && families.get(model.familyId)?.manufacturerId;
    const component = catalogue.components.find(item => item.id === componentId);
    const candidates: Candidate[] = [...(related.get(query.modelId + "/" + componentId)?.values() ?? [])]
      .filter(part => part.manufacturerId === manufacturer)
      .map(part => ({ part, fit: part.id === query.partId ? decision : engine.evaluate({ ...query, partId: part.id }) }))
      .filter(item => recommendable(item.fit));
    const alternatives = candidates.filter(candidate => candidate.part.id !== query.partId).sort((a, b) =>
      Number(b.fit.verdict === "documented-compatible") - Number(a.fit.verdict === "documented-compatible") ||
      a.fit.missingFields.length - b.fit.missingFields.length ||
      (order?.part?.(b.part.id) ?? 0) - (order?.part?.(a.part.id) ?? 0) || a.part.partNumber.localeCompare(b.part.partNumber));

    const needs = new Set([...decision.missingFields, ...candidates.flatMap(candidate => candidate.fit.missingFields)]);
    const available = model?.fields.filter(field => needs.has(field.id) && query.configuration?.[field.id] == null &&
      !skipped.includes(field.id)) ?? [];
    // Counterfactuals choose a question, never a verdict. Large sets safely use observed
    // coverage as a secondary heuristic instead of running an unbounded simulation.
    let budget = 1600;
    const scored = available.map(field => {
      const peers = candidates.filter(candidate => candidate.fit.missingFields.includes(field.id));
      const cost = field.values.length * (peers.length + (query.partId ? 1 : 0));
      let distinguishes = 0;
      let changesVerdict = 0;
      let narrowsCandidates = 0;
      if (cost <= budget) {
        budget -= cost;
        const answers = field.values.map(value => {
          const configuration = { ...query.configuration, [field.id]: value };
          return {
            viable: peers.filter(({ part }) => recommendable(engine.evaluate({ ...query, partId: part.id, configuration })))
              .map(({ part }) => part.id),
            verdict: query.partId ? engine.evaluate({ ...query, configuration }).verdict : "",
          };
        });
        distinguishes = separation(answers.map(answer => answer.viable.join(",")));
        narrowsCandidates = peers.length ? answers.reduce((total, answer) =>
          total + (answer.viable.length ? 1 - answer.viable.length / peers.length : 0), 0) / answers.length : 0;
        changesVerdict = separation(answers.map(answer => answer.verdict));
      }
      return { field, distinguishes, narrowsCandidates, changesVerdict, coverage: peers.length, selected: Number(decision.missingFields.includes(field.id)) };
    });
    const evidenceOrder = (a: typeof scored[number], b: typeof scored[number]) => b.distinguishes - a.distinguishes ||
      b.narrowsCandidates - a.narrowsCandidates || b.changesVerdict - a.changesVerdict || b.coverage - a.coverage || b.selected - a.selected;
    scored.sort(evidenceOrder);
    const baseline = scored[0];
    const preferred = baseline && scored.find(item => evidenceOrder(baseline, item) === 0 && order?.question?.(item.field.id));
    const question: RankedQuestion | undefined = preferred && preferred !== baseline ? { ...preferred, personalized: true } : baseline;
    return {
      decision, alternatives, question, fields: model?.fields ?? [], relevant: [...needs],
      constraints: explainConstraints(decision, query.configuration),
      relationships: { model, family: model && families.get(model.familyId), manufacturer: catalogue.manufacturers.find(item => item.id === manufacturer),
        component, part: byPart.get(query.partId) },
    };
  }

  return { assess, evaluate: engine.evaluate };
}
