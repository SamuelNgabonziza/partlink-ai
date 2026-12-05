import type { Catalogue } from "../catalogue/types.ts";
import { isCurrency } from "./quotation.ts";
import type { Currency } from "./quotation.ts";

export const feedbackKinds = ["device", "identifier", "selected", "completed", "rejected", "question"] as const;
export type Feedback = { kind: typeof feedbackKinds[number]; id: string; model?: string | undefined };
export const preferredConditions = ["new", "refurbished", "used"] as const;
type Condition = typeof preferredConditions[number];
type Budget = { currency: Currency; minor: number };
const maxFeedback = 24;

export interface RankingPreferences {
  enabled: boolean;
  preferredManufacturerId: string;
  corrections: Record<string, string>;
  feedback?: Feedback[] | undefined;
  supplierId?: string | undefined;
  condition?: Condition | undefined;
  budget?: Budget | undefined;
}

export const defaultRanking: RankingPreferences = { enabled: false, preferredManufacturerId: "", corrections: {} };
const maxCorrections = 24;

export function correctionGroup(ids: readonly string[]) {
  return [...new Set(ids)].sort().join("|");
}

export function readRanking(catalogue: Catalogue, value: unknown): RankingPreferences {
  if (!value || typeof value !== "object" || !("enabled" in value) || value.enabled !== true) return defaultRanking;
  const preferredManufacturerId = "preferredManufacturerId" in value &&
    catalogue.manufacturers.some(item => item.id === value.preferredManufacturerId) ? String(value.preferredManufacturerId) : "";
  const corrections: RankingPreferences["corrections"] = {};
  if ("corrections" in value && value.corrections && typeof value.corrections === "object") {
    const models = new Set(catalogue.models.map(item => item.id));
    for (const [key, id] of Object.entries(value.corrections).slice(-maxCorrections)) {
      const ids = key.split("|");
      if (ids.length >= 2 && ids.every(modelId => models.has(modelId)) && key === correctionGroup(ids) &&
          typeof id === "string" && ids.includes(id)) corrections[key] = id;
    }
  }
  const models = new Map(catalogue.models.map(item => [item.id, item]));
  const parts = new Set(catalogue.parts.map(item => item.id));
  const feedback = new Map<string, Feedback>();
  if ("feedback" in value && Array.isArray(value.feedback)) for (const entry of value.feedback.slice(-maxFeedback)) {
    if (!entry || typeof entry !== "object" || !feedbackKinds.includes(entry.kind) || typeof entry.id !== "string") continue;
    if (entry.kind === "device") {
      if (models.has(entry.id)) feedback.set("device:" + entry.id, { kind: "device", id: entry.id });
      continue;
    }
    if (typeof entry.model !== "string") continue;
    const model = models.get(entry.model);
    if (!model || !(entry.kind === "question" ? model.fields.some(field => field.id === entry.id) : parts.has(entry.id))) continue;
    const clean: Feedback = { kind: entry.kind, id: entry.id, model: model.id };
    feedback.delete(feedbackKey(clean));
    feedback.set(feedbackKey(clean), clean);
  }
  const supplierId = "supplierId" in value && typeof value.supplierId === "string" &&
    /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value.supplierId) ? value.supplierId : undefined;
  const condition = "condition" in value ? preferredConditions.find(item => item === value.condition) : undefined;
  const candidate = "budget" in value ? value.budget : null;
  const budget = candidate && typeof candidate === "object" && "currency" in candidate && isCurrency(candidate.currency) &&
    "minor" in candidate && typeof candidate.minor === "number" && Number.isSafeInteger(candidate.minor) &&
    candidate.minor > 0 && candidate.minor <= 1_000_000_000 ? { currency: candidate.currency, minor: candidate.minor } : undefined;
  return { enabled: true, preferredManufacturerId, corrections,
    ...(feedback.size ? { feedback: [...feedback.values()] } : {}),
    ...(supplierId ? { supplierId } : {}), ...(condition ? { condition } : {}), ...(budget ? { budget } : {}) };
}

function feedbackKey(entry: Feedback) {
  // The latest explicit part decision replaces the prior preference for that exact model and part.
  return entry.kind === "device" || entry.kind === "question" ? [entry.kind, entry.model, entry.id].join(":") :
    ["part", entry.model, entry.id].join(":");
}

export function rememberFeedback(ranking: RankingPreferences, entry: Feedback): RankingPreferences {
  if (!ranking.enabled) return ranking;
  const current = ranking.feedback?.find(item => feedbackKey(item) === feedbackKey(entry));
  if (entry.kind === "selected" && (current?.kind === "completed" || current?.kind === "identifier")) return ranking;
  const previous = ranking.feedback?.filter(item => feedbackKey(item) !== feedbackKey(entry)) ?? [];
  return { ...ranking, feedback: [...previous.slice(1 - maxFeedback), entry] };
}

export function partSignal(ranking: RankingPreferences | undefined, model: string | undefined, id: string) {
  const kind = ranking?.enabled && model ? ranking.feedback?.find(entry => entry.id === id && entry.model === model && entry.kind !== "question")?.kind : undefined;
  switch (kind) {
    case "completed": return { score: 3, reason: "Based on a repair you confirmed as completed" };
    case "identifier": return { score: 2, reason: "Ranked using your confirmed part identifier" };
    case "selected": return { score: 1, reason: "Previously selected component" };
    case "rejected": return { score: -2, reason: "You asked to rank this component lower" };
    default: return { score: 0, reason: "" };
  }
}

export function offerPreference(ranking: RankingPreferences | undefined, offer: { total: number | null; currency: unknown; condition: string; supplierId?: string | null | undefined }) {
  if (!ranking?.enabled) return { score: 0, reason: "" };
  const reasons = [];
  if (ranking.budget && offer.total !== null && ranking.budget.currency === offer.currency && offer.total <= ranking.budget.minor) reasons.push("Matches your preferred budget");
  if (ranking.condition && offer.condition === ranking.condition) reasons.push("Matches your preferred condition");
  if (ranking.supplierId && offer.supplierId === ranking.supplierId) reasons.push("Preferred supplier");
  return { score: reasons.length, reason: reasons.join(" · ") };
}

type OfferGroup = Parameters<typeof offerPreference>[1] & { eligible: boolean; group: string };

export function rerankTies<T>(rows: readonly T[], group: (row: T) => string, score: (row: T) => number) {
  const buckets = new Map<string, T[]>();
  for (const row of rows) {
    const key = group(row);
    const bucket = buckets.get(key) ?? [];
    bucket.push(row);
    buckets.set(key, bucket);
  }
  for (const bucket of buckets.values()) bucket.sort((a, b) => score(b) - score(a));
  // Keep each evidence group in its original slots, even when the slots are interleaved.
  const positions = new Map<string, number>();
  return rows.map(row => {
    const key = group(row);
    const position = positions.get(key) ?? 0;
    positions.set(key, position + 1);
    return buckets.get(key)![position]!;
  });
}

export function orderPersonalOffers<T extends OfferGroup>(rows: readonly T[], ranking?: RankingPreferences) {
  const scored = rows.map((row, index) => ({
    row, index, preference: offerPreference(row.eligible ? ranking : undefined, row),
  }));
  return scored.some(row => row.preference.score) ?
    rerankTies(scored, item => item.row.group, item => item.preference.score) : scored;
}

export function confirmedDevice(ranking: RankingPreferences | undefined, id: string) {
  return Boolean(ranking?.enabled && ranking.feedback?.some(item => item.kind === "device" && item.id === id));
}

export function familiarRepair(catalogue: Catalogue, ranking: RankingPreferences) {
  if (!ranking.enabled) return;
  const counts = new Map<string, number>();
  const completed = (ranking.feedback ?? []).flatMap(event => {
    if (event.kind !== "completed" || !event.model) return [];
    const part = catalogue.parts.find(item => item.id === event.id);
    if (!part) return [];
    counts.set(part.componentId, (counts.get(part.componentId) ?? 0) + 1);
    return [{ model: event.model, componentId: part.componentId }];
  });
  return completed.reverse().sort((a, b) => counts.get(b.componentId)! - counts.get(a.componentId)!)[0];
}

export function learnCorrection(preferences: RankingPreferences, ids: readonly string[], confirmedId: string): RankingPreferences {
  if (!preferences.enabled || ids.length < 2 || ids[0] === confirmedId || !ids.includes(confirmedId)) return preferences;
  const group = correctionGroup(ids);
  const previous = Object.entries(preferences.corrections).filter(([key]) => key !== group).slice(1 - maxCorrections);
  return { ...preferences, corrections: Object.fromEntries([...previous, [group, confirmedId]]) };
}
