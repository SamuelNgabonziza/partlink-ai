import type { Catalogue } from "../catalogue/types.ts";

function words(text: string): string {
  return text.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

function containsIdentifier(text: string, identifier: string): boolean {
  return Boolean(identifier) && (" " + text + " ").includes(" " + identifier + " ");
}

export function identifyCandidates(catalogue: Catalogue, input: string) {
  const text = words(input.slice(0, 4000));
  const parts = catalogue.parts.filter(part => containsIdentifier(text, words(part.partNumber)));
  const mentionedManufacturerIds = catalogue.manufacturers
    .filter(manufacturer => containsIdentifier(text, words(manufacturer.name))).map(item => item.id);
  const assertedModelIds = new Set(catalogue.assertions.filter(assertion => parts.some(part => part.id === assertion.partId))
    .map(assertion => catalogue.variants.find(variant => variant.id === assertion.variantId)?.modelId));
  const models = catalogue.models.flatMap(model => {
    const manufacturerId = catalogue.families.find(family => family.id === model.familyId)?.manufacturerId;
    if (mentionedManufacturerIds.length && !mentionedManufacturerIds.some(id => id === manufacturerId)) return [];
    const matches = [model.name, ...model.aliases].filter(alias => containsIdentifier(text, words(alias)));
    // A short standalone alias only narrows the list. It never confirms a model.
    const strength = matches.some(alias => words(alias).includes(" ")) ? "identifier" :
      matches.length ? "short-token" : assertedModelIds.has(model.id) ? "part-cross-reference" : null;
    return strength ? [{ id: model.id, label: model.name, manufacturerId, strength }] : [];
  });
  const touchpad = /\b(TOUCHPAD|TRACKPAD|TOUCH PAD|TRACK PAD)\b/.test(text);
  const keyboard = /\b(KEYBOARD|KEY BOARD)\b/.test(text);
  const category: "touchpad" | "keyboard" | null = touchpad === keyboard ? null : touchpad ? "touchpad" : "keyboard";
  return { models, parts, category, mentionedManufacturerIds, ambiguous: models.length > 1 || parts.length > 1 };
}
