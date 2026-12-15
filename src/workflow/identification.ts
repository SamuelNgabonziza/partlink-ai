import type { Catalogue } from "../catalogue/types.ts";
import { confirmedDevice, correctionGroup, partSignal, rerankTies } from "./part-adapt.ts";
import type { RankingPreferences } from "./part-adapt.ts";
import { suggestRepairIntent } from "./repair-intent.ts";

const signalOrder = { identifier: 4, "ocr-correction": 3, "short-token": 2, "part-cross-reference": 1 } as const;
type Strength = keyof typeof signalOrder;
type IdentifierMatch = "exact" | "separator" | "ocr-correction";

interface IdentificationOptions {
  source?: "typed" | "ocr";
  ranking?: RankingPreferences | undefined;
}

function words(text: string): string {
  return text.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

function containsIdentifier(text: string, identifier: string): boolean {
  return Boolean(identifier) && (" " + text + " ").includes(" " + identifier + " ");
}

const confusable = ["0O", "1IL", "2Z", "5S", "6G", "8B"];
const compact = (value: string) => words(value).replaceAll(" ", "");

function oneVisualSubstitution(observed: string, expected: string) {
  if (observed.length !== expected.length || expected.length < 5) return false;
  const differences = [...observed].flatMap((value, index) => value === expected[index] ? [] : [[value, expected[index]!]]);
  return differences.length === 1 && confusable.some(group => differences[0]!.every(value => group.includes(value)));
}

const modelField = /\bMODEL(?:[ \t]+(?:NUMBER|NO\.?))?(?:[ \t]*[:#][ \t]*|[ \t]+)([A-Z0-9][A-Z0-9./_-]*)/g;
const partField = /\b(?:PART(?:[ \t]+(?:NUMBER|NO\.?))?|P[ \t]*\/[ \t]*N)(?:[ \t]*[:#][ \t]*|[ \t]+)([A-Z0-9][A-Z0-9./_-]*)/g;

function labelText(input: string) {
  return input.slice(0, 4000).normalize("NFKC").toUpperCase().replace(/[‐‑‒–—―]/g, "-")
    .replace(/\b(?:S[ \t]*\/[ \t]*N|SERIAL(?:[ \t]+(?:NUMBER|NO\.?))?)[ \t:#].*$/gm, "");
}

export function extractLabelIdentifiers(input: string) {
  const text = labelText(input);
  const unique = (pattern: RegExp) => {
    const values = new Set(Array.from(text.matchAll(pattern), match => match[1]!)
      .filter(value => value.length <= 80 && /\d/.test(value)));
    return values.size === 1 ? [...values][0]! : "";
  };
  return { model: unique(modelField), part: unique(partField) };
}

function readStructured(values: readonly string[], identifiers: readonly string[], permitCorrection: boolean) {
  const byValue = new Map<string, IdentifierMatch>();
  for (const value of values) {
    if (value.length < 5 || !/\d/.test(value)) continue;
    if (identifiers.includes(value)) {
      byValue.set(value, "separator");
    } else if (permitCorrection) {
      for (const expected of identifiers) {
        if (!byValue.has(expected) && oneVisualSubstitution(value, expected)) byValue.set(expected, "ocr-correction");
      }
    }
  }
  return byValue;
}

export function identifyCandidates(catalogue: Catalogue, input: string, options: IdentificationOptions = {}) {
  const source = options.source ?? "typed";
  const raw = labelText(input);
  const text = words(raw.replace(modelField, " ").replace(partField, " "));
  const modelValues = [...raw.matchAll(modelField)].map(match => words(match[1]!));
  const partValues = [...raw.matchAll(partField)].map(match => words(match[1]!));
  const partReads = readStructured(partValues.map(compact), catalogue.parts.map(part => compact(part.partNumber)), source === "ocr");
  const modelReads = readStructured(modelValues.map(compact), catalogue.models.flatMap(model => model.aliases.map(compact)), source === "ocr");
  const partMatches = catalogue.parts.flatMap(part => {
    const identifier = words(part.partNumber);
    const method = partValues.includes(identifier) || containsIdentifier(text, identifier) ? "exact" : partReads.get(compact(part.partNumber));
    return method ? [{ part, method }] : [];
  });
  const ranking = options.ranking?.enabled ? options.ranking : undefined;
  const parts = partMatches.map(match => match.part);
  const mentionedManufacturerIds = catalogue.manufacturers
    .filter(manufacturer => containsIdentifier(text, words(manufacturer.name))).map(item => item.id);
  const assertedModelIds = new Set(catalogue.assertions.filter(assertion => parts.some(part => part.id === assertion.partId))
    .map(assertion => catalogue.variants.find(variant => variant.id === assertion.variantId)?.modelId));
  const matches = catalogue.models.flatMap(model => {
    const manufacturerId = catalogue.families.find(family => family.id === model.familyId)?.manufacturerId;
    const aliases = [model.name, ...model.aliases].filter(alias => modelValues.includes(words(alias)) || containsIdentifier(text, words(alias)));
    const structured = model.aliases.map(alias => modelReads.get(compact(alias)));
    const strength: Strength | null = aliases.some(alias => words(alias).includes(" ")) || structured.includes("separator")
      ? "identifier" : structured.includes("ocr-correction") ? "ocr-correction" : aliases.length ? "short-token" :
        assertedModelIds.has(model.id) ? "part-cross-reference" : null;
    const manufacturerMatches = !mentionedManufacturerIds.length || mentionedManufacturerIds.some(id => id === manufacturerId);
    return strength && (manufacturerMatches || strength === "identifier") ? [{ id: model.id, label: model.name, manufacturerId, strength }] : [];
  });
  const models = matches.map(candidate => {
    const group = correctionGroup(matches.filter(item => item.strength === candidate.strength).map(item => item.id));
    const learned = ranking?.corrections[group] === candidate.id ? "correction" as const :
      confirmedDevice(ranking, candidate.id) ? "confirmed" as const :
      ranking?.preferredManufacturerId && ranking.preferredManufacturerId === candidate.manufacturerId ? "preference" as const : null;
    return { ...candidate, learned };
  }).sort((a, b) => signalOrder[b.strength] - signalOrder[a.strength] || preferenceScore(b.learned) - preferenceScore(a.learned));
  const touchpad = /\b(TOUCHPAD|TRACKPAD|TOUCH PAD|TRACK PAD)\b/.test(text);
  const keyboard = /\b(KEYBOARD|KEY BOARD|KEYCAPS)\b/.test(text);
  const explicitCategory = touchpad === keyboard ? null : touchpad ? "touchpad" as const : "keyboard" as const;
  const inferredCategory = source === "typed" && !touchpad && !keyboard && !parts.length ? suggestRepairIntent(text) : null;
  const category = explicitCategory ?? inferredCategory;
  const model = models[0]?.strength !== models[1]?.strength ? models[0]?.id : undefined;
  const scoredParts = partMatches.map(match => ({ ...match, personalization: partSignal(ranking, model, match.part.id) }));
  const rankedParts = scoredParts.some(match => match.personalization.score) ?
    rerankTies(scoredParts, match => match.method, match => match.personalization.score) : scoredParts;
  return { source, models, parts: rankedParts.map(match => match.part), partMatches: rankedParts, category, inferredCategory, mentionedManufacturerIds,
    ambiguous: models.length > 1 || parts.length > 1,
    needsReview: models.some(item => item.strength !== "identifier") || partMatches.some(item => item.method !== "exact") };
}

function preferenceScore(reason: "correction" | "confirmed" | "preference" | null) {
  return reason === "correction" ? 3 : reason === "confirmed" ? 2 : reason === "preference" ? 1 : 0;
}
