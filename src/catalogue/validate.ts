import type { Catalogue } from "./types.ts";

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("Invalid catalogue: " + message);
}

function indexById<T extends { readonly id: string }>(records: readonly T[], kind: string): Map<string, T> {
  const index = new Map<string, T>();
  for (const record of records) {
    requireValid(record.id.trim() && !index.has(record.id), "missing or duplicate " + kind + " ID " + record.id);
    index.set(record.id, record);
  }
  return index;
}

// This validates the authored snapshot's relationships. Future external adapters must parse shape first.
export function validateCatalogue(catalogue: Catalogue): void {
  requireValid(catalogue.schemaVersion === 1, "unsupported schema version");
  indexById(catalogue.revisions, "revision");
  let previous;
  for (const revision of catalogue.revisions) {
    requireValid(isCalendarDate(revision.date), "invalid revision date " + revision.id);
    requireValid(revision.previousId === previous?.id && (!previous || revision.date >= previous.date),
      "broken revision history at " + revision.id);
    previous = revision;
  }
  requireValid(previous && previous.id === catalogue.revisionId, "current revision must be the latest history entry");

  const manufacturers = indexById(catalogue.manufacturers, "manufacturer");
  const families = indexById(catalogue.families, "family");
  const variants = indexById(catalogue.variants, "variant");
  const components = indexById(catalogue.components, "component");
  const parts = indexById(catalogue.parts, "part");
  const sources = indexById(catalogue.sources, "source");
  indexById(catalogue.models, "model");
  indexById(catalogue.assertions, "assertion");

  for (const family of families.values()) {
    requireValid(manufacturers.has(family.manufacturerId), "unknown manufacturer for " + family.id);
  }
  const modelFields = new Map<string, Map<string, ReadonlySet<string>>>();
  for (const model of catalogue.models) {
    requireValid(families.has(model.familyId), "unknown family for " + model.id);
    const fields = new Map<string, ReadonlySet<string>>();
    for (const field of indexById(model.fields, "configuration field").values()) {
      const values = new Set(field.values);
      requireValid(values.size && values.size === field.values.length && !field.values.some(value => !value.trim()),
        "invalid values for " + model.id + "/" + field.id);
      fields.set(field.id, values);
    }
    modelFields.set(model.id, fields);
  }

  for (const variant of variants.values()) {
    const fields = modelFields.get(variant.modelId);
    requireValid(fields, "unknown model for " + variant.id);
    const used = new Set<string>();
    for (const condition of variant.conditions) {
      requireValid(!used.has(condition.fieldId) && fields.get(condition.fieldId)?.has(condition.value),
        "invalid or duplicate condition for " + variant.id + "/" + condition.fieldId);
      used.add(condition.fieldId);
    }
  }

  const partKeys = new Set<string>();
  for (const part of parts.values()) {
    requireValid(manufacturers.has(part.manufacturerId), "unknown manufacturer for " + part.id);
    requireValid(components.has(part.componentId), "unknown component for " + part.id);
    const number = part.partNumber.toUpperCase().replace(/[\s-]+/g, "");
    const key = part.manufacturerId + "/" + number;
    requireValid(number && !partKeys.has(key), "missing or duplicate manufacturer part number " + part.id);
    partKeys.add(key);
  }

  for (const source of sources.values()) {
    const url = URL.parse(source.url);
    requireValid(url?.protocol === "https:" && url.hostname && !url.username && !url.password,
      "source needs a credential-free HTTPS URL: " + source.id);
  }

  for (const assertion of catalogue.assertions) {
    requireValid(variants.has(assertion.variantId) && parts.has(assertion.partId), "broken scope for " + assertion.id);
    requireValid(assertion.effect === "compatible" || assertion.outsideScope === "unknown",
      "only positive assertions may specify an exclusion outside scope: " + assertion.id);
    requireValid(assertion.citations.length, "missing citation for " + assertion.id);
    for (const citation of assertion.citations) {
      requireValid(sources.has(citation.sourceId) && citation.locator.trim(), "invalid citation for " + assertion.id);
    }
    const review = assertion.verification;
    if (review.status === "verified") {
      requireValid(isCalendarDate(review.verifiedOn), "invalid verification date for " + assertion.id);
      requireValid(review.reviewBy === undefined ||
        (isCalendarDate(review.reviewBy) && review.reviewBy >= review.verifiedOn),
      "invalid review deadline for " + assertion.id);
    }
  }
}
