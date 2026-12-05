import type { Catalogue, Configuration } from "./types.ts";
import type { ReviewedPart } from "./import-contract.ts";
import { createPartGraph } from "../compatibility/part-graph.ts";

const whole = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function evidenceForImport(part: Pick<ReviewedPart, "manufacturer" | "model" | "partNumber" | "category">, trusted: Catalogue) {
  const manufacturers = trusted.manufacturers.filter(item => whole(item.name) === whole(part.manufacturer));
  if (manufacturers.length !== 1) return null;
  const manufacturer = manufacturers[0]!;
  const families = trusted.families.filter(item => item.manufacturerId === manufacturer.id);
  const models = trusted.models.filter(item => families.some(family => family.id === item.familyId) &&
    [item.name, ...item.aliases].some(alias => whole(alias) === whole(part.model)));
  const parts = trusted.parts.filter(item => item.manufacturerId === manufacturer.id && whole(item.partNumber) === whole(part.partNumber));
  if (models.length !== 1 || parts.length !== 1) return null;
  const model = models[0]!;
  const selected = parts[0]!;
  const components = trusted.components.filter(item => item.id === selected.componentId && (
    part.category === item.category || whole(item.name) === part.category || item.category + " " + item.kind === part.category
  ));
  if (!components.length) return null;
  const modelVariants = trusted.variants.filter(item => item.modelId === model.id);
  const replacements = trusted.parts.filter(item => item.manufacturerId === manufacturer.id && item.componentId === selected.componentId);
  const assertions = trusted.assertions.filter(item => replacements.some(replacement => replacement.id === item.partId) &&
    modelVariants.some(v => v.id === item.variantId));
  if (!assertions.some(item => item.partId === selected.id)) return null;
  const variants = modelVariants.filter(v => assertions.some(item => item.variantId === v.id));
  const fields = model.fields.filter(field => variants.some(v => v.conditions.some(condition => condition.fieldId === field.id)));
  const catalogue: Catalogue = {
    schemaVersion: 1, revisionId: trusted.revisionId, revisions: trusted.revisions, manufacturers,
    families: families.filter(family => family.id === model.familyId), models: [{ ...model, fields }], variants,
    components, parts: replacements.filter(item => assertions.some(assertion => assertion.partId === item.id)), assertions,
    sources: trusted.sources.filter(source => assertions.some(assertion => assertion.citations.some(citation => citation.sourceId === source.id))),
  };
  return { catalogue, modelId: model.id, partId: selected.id, componentId: selected.componentId, fields };
}

export type ImportEvidence = NonNullable<ReturnType<typeof evidenceForImport>>;

export function evaluateImportedFit(evidence: ImportEvidence, configuration: Configuration, asOf: string) {
  return createPartGraph(evidence.catalogue, { asOf, audience: "public" }).evaluate({
    modelId: evidence.modelId, partId: evidence.partId, configuration,
  });
}
