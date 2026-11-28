import type { Catalogue, CompatibilityAssertion, Condition, Configuration, EvidenceSource } from "../catalogue/types.ts";
import { isCalendarDate, validateCatalogue } from "../catalogue/validate.ts";

export type Verdict =
  | "documented-compatible"
  | "conditional-compatibility"
  | "documented-mismatch"
  | "insufficient-information"
  | "conflicting-evidence"
  | "unsupported-device";

export interface CompatibilityQuery {
  readonly modelId: string;
  readonly partId: string;
  readonly configuration?: Configuration;
}

export interface EvaluationPolicy {
  readonly asOf: string;
  readonly audience: "local" | "public";
}

interface ResolvedCitation {
  readonly source: EvidenceSource;
  readonly locator: string;
}

interface EligibleAssertion {
  readonly assertion: CompatibilityAssertion;
  readonly conditions: readonly Condition[];
  readonly citations: readonly ResolvedCitation[];
  readonly verifiedOn: string;
}

export interface DecisionEvidence {
  readonly assertionId: string;
  readonly effect: CompatibilityAssertion["effect"];
  readonly disposition: "supports" | "opposes" | "pending" | "outside-scope";
  readonly conditions: readonly Condition[];
  readonly missingFields: readonly string[];
  readonly contradictedFields: readonly string[];
  readonly citations: readonly ResolvedCitation[];
  readonly verifiedOn: string;
}

export interface CompatibilityResult {
  readonly verdict: Verdict;
  readonly explanation: string;
  readonly modelId: string;
  readonly partId: string;
  readonly revisionId: string;
  readonly asOf: string;
  readonly audience: EvaluationPolicy["audience"];
  readonly missingFields: readonly string[];
  readonly invalidFields: readonly string[];
  readonly evidence: readonly DecisionEvidence[];
}

const explanations: Record<Verdict, string> = {
  "documented-compatible": "Eligible documentation supports this part for the confirmed configuration.",
  "conditional-compatibility": "Documentation identifies a possible fit. Confirm the missing configuration before relying on it.",
  "documented-mismatch": "Eligible documentation explicitly excludes this part for the confirmed configuration.",
  "insufficient-information": "Eligible documentation does not establish fit or mismatch for this model and part.",
  "conflicting-evidence": "Eligible evidence both supports and opposes this fit. Review the cited assertions before sourcing.",
  "unsupported-device": "The selected device model is outside this catalogue revision.",
};

function assessEvidence(rule: EligibleAssertion, configuration: Configuration): DecisionEvidence {
  const { assertion, conditions, citations, verifiedOn } = rule;
  const missingFields: string[] = [];
  const contradictedFields: string[] = [];
  for (const { fieldId, value } of conditions) {
    const confirmed = Object.hasOwn(configuration, fieldId) ? configuration[fieldId] : undefined;
    if (confirmed == null) missingFields.push(fieldId);
    else if (confirmed !== value) contradictedFields.push(fieldId);
  }

  let disposition: DecisionEvidence["disposition"];
  if (contradictedFields.length) {
    disposition = assertion.outsideScope === "mismatch" ? "opposes" : "outside-scope";
  } else if (missingFields.length) {
    disposition = "pending";
  } else {
    disposition = assertion.effect === "compatible" ? "supports" : "opposes";
  }

  return {
    assertionId: assertion.id, effect: assertion.effect, disposition, conditions, citations, verifiedOn,
    missingFields: disposition === "pending" ? missingFields : [], contradictedFields,
  };
}

export function createCompatibilityEngine(catalogue: Catalogue, policy: EvaluationPolicy) {
  validateCatalogue(catalogue);
  const { asOf, audience } = policy;
  if (!isCalendarDate(asOf)) throw new Error("Compatibility evaluation requires a valid ISO calendar date.");
  if (audience !== "local" && audience !== "public") throw new Error("Invalid compatibility audience.");

  const models = new Map(catalogue.models.map(model => [model.id, model]));
  const partIds = new Set(catalogue.parts.map(part => part.id));
  const variants = new Map(catalogue.variants.map(variant => [variant.id, variant]));
  const sources = new Map(catalogue.sources.map(source => [source.id, source]));
  const rulesByModel = new Map<string, Map<string, EligibleAssertion[]>>();
  const heldPairs = new Map<string, Set<string>>();
  for (const assertion of catalogue.assertions) {
    const review = assertion.verification;
    if (review.status !== "verified" || review.verifiedOn > asOf || (review.reviewBy && asOf > review.reviewBy)) continue;

    // Validation establishes both references before any rule can enter the index.
    const variant = variants.get(assertion.variantId)!;
    const citations = assertion.citations.map(citation => ({
      source: sources.get(citation.sourceId)!,
      locator: citation.locator,
    }));
    if (audience === "public" && citations.some(citation => citation.source.reuse !== "public-approved")) {
      // Dropping one side of a restricted evidence set could manufacture a positive public verdict.
      let heldParts = heldPairs.get(variant.modelId);
      if (!heldParts) {
        heldParts = new Set();
        heldPairs.set(variant.modelId, heldParts);
      }
      heldParts.add(assertion.partId);
      continue;
    }

    let modelRules = rulesByModel.get(variant.modelId);
    if (!modelRules) {
      modelRules = new Map();
      rulesByModel.set(variant.modelId, modelRules);
    }
    let partRules = modelRules.get(assertion.partId);
    if (!partRules) {
      partRules = [];
      modelRules.set(assertion.partId, partRules);
    }
    partRules.push({ assertion, conditions: variant.conditions, citations, verifiedOn: review.verifiedOn });
  }

  return {
    evaluate(query: CompatibilityQuery): CompatibilityResult {
      const { modelId, partId, configuration = {} } = query;
      const model = models.get(modelId);
      const base = { modelId, partId, revisionId: catalogue.revisionId, asOf, audience };
      const result = (
        verdict: Verdict,
        evidence: readonly DecisionEvidence[] = [],
        missingFields: readonly string[] = [],
        invalidFields: readonly string[] = [],
        explanation = explanations[verdict],
      ): CompatibilityResult => ({ ...base, verdict, explanation, evidence, missingFields, invalidFields });

      if (!model) return result("unsupported-device");
      if (!partIds.has(partId)) {
        return result("insufficient-information", [], [], [], "This part ID is absent from the catalogue.");
      }

      const fields = new Map(model.fields.map(field => [field.id, field.values]));
      const invalidFields = Object.keys(configuration).filter(fieldId => {
        const allowed = fields.get(fieldId);
        const value = configuration[fieldId];
        return !allowed || (value !== null && (value === undefined || !allowed.includes(value)));
      }).sort();
      if (invalidFields.length) {
        return result("insufficient-information", [], [], invalidFields, "Correct the invalid configuration fields before checking fit.");
      }
      if (heldPairs.get(modelId)?.has(partId)) {
        return result("insufficient-information", [], [], [], "This model and part do not have a cleared public evidence set.");
      }

      const rules = rulesByModel.get(modelId)?.get(partId) ?? [];
      const evidence = rules.map(rule => assessEvidence(rule, configuration));
      const supporting = evidence.some(item => item.disposition === "supports");
      const opposing = evidence.some(item => item.disposition === "opposes");
      const pending = evidence.filter(item => item.disposition === "pending");
      const pendingSupport = pending.some(item => item.effect === "compatible");
      const pendingOpposition = evidence.some((item, index) => item.disposition === "pending" &&
        (item.effect === "mismatch" || rules[index]?.assertion.outsideScope === "mismatch"));
      const missingFields = [...new Set(pending.flatMap(item => item.missingFields))].sort();

      if (supporting && opposing) return result("conflicting-evidence", evidence);
      if ((supporting && pendingOpposition) || (!supporting && pendingSupport)) {
        const explanation = supporting || opposing
          ? "The result depends on missing configuration that could change the current evidence assessment."
          : explanations["conditional-compatibility"];
        return result("conditional-compatibility", evidence, missingFields, [], explanation);
      }
      if (supporting) return result("documented-compatible", evidence);
      if (opposing) return result("documented-mismatch", evidence);
      return result("insufficient-information", evidence, missingFields);
    },
  };
}
