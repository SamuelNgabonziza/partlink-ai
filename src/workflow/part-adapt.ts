import type { Catalogue } from "../catalogue/types.ts";

export interface RankingPreferences {
  enabled: boolean;
  preferredManufacturerId: string;
  corrections: Record<string, string>;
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
  return { enabled: true, preferredManufacturerId, corrections };
}

export function learnCorrection(preferences: RankingPreferences, ids: readonly string[], confirmedId: string): RankingPreferences {
  if (!preferences.enabled || ids.length < 2 || ids[0] === confirmedId || !ids.includes(confirmedId)) return preferences;
  const group = correctionGroup(ids);
  const previous = Object.entries(preferences.corrections).filter(([key]) => key !== group).slice(1 - maxCorrections);
  return { ...preferences, corrections: Object.fromEntries([...previous, [group, confirmedId]]) };
}
