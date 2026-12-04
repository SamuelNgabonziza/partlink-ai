import { catalogue } from "./demo-catalogue.ts";
import type { RepairDraft } from "./repair-draft.ts";
import { isCurrency, isOfferDetails } from "./quotation.ts";
import type { Currency } from "./quotation.ts";
import { readRanking } from "./part-adapt.ts";
import type { RankingPreferences } from "./part-adapt.ts";

export const workspaceKey = "partlink.workspace.v1";
const maxStorageLength = 1_000_000;
export interface Preferences {
  remember: boolean;
  currency: Currency;
  category: "keyboard" | "touchpad";
}
export interface SavedJob {
  id: string;
  savedAt: string;
  revision: string;
  draft: RepairDraft;
}
export interface Workspace {
  version: 1;
  preferences: Preferences;
  recent: string[];
  manufacturerCounts: Record<string, number>;
  jobs: SavedJob[];
  ranking?: RankingPreferences | undefined;
}
export const emptyWorkspace: Workspace = {
  version: 1,
  preferences: { remember: false, currency: "UGX", category: "keyboard" },
  recent: [], manufacturerCounts: {}, jobs: [],
};

export interface WorkspaceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
function bounded(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max;
}
const amountKeys = ["unitCost", "transport", "additional", "labourCost", "labourCharge", "partsCharge"];

function validDraft(value: unknown): value is RepairDraft {
  if (!object(value) || !isCurrency(value.currency) || !object(value.configuration) || !object(value.quote)) return false;
  const quote = value.quote;
  if (!["modelId", "componentId", "partId", "selectedOfferId"].every(key => bounded(value[key], 100)) ||
      !bounded(value.quantity, 3) || !bounded(value.location, 100) || !bounded(value.requirements, 600) ||
      !bounded(value.enquiry, 3000) || !amountKeys.every(key => bounded(quote[key], 18)) ||
      !Object.entries(value.configuration).every(([key, item]) => key.length <= 100 && (item === null || bounded(item, 100)))) return false;
  return Array.isArray(value.offers) && value.offers.length <= 20 && value.offers.every(offer =>
    object(offer) && bounded(offer.id, 100) && bounded(offer.supplier, 80) && bounded(offer.unitCost, 18) &&
    bounded(offer.transport, 18) && bounded(offer.note, 250) && typeof offer.simulated === "boolean" && isCurrency(offer.currency) &&
    (offer.details === undefined || isOfferDetails(offer.details)));
}

const modelIds = new Set(catalogue.models.map(model => model.id));
const manufacturerIds = new Set(catalogue.manufacturers.map(item => item.id));

export function readWorkspace(storage: WorkspaceStorage): Workspace {
  const serialized = storage.getItem(workspaceKey);
  if (!serialized) return emptyWorkspace;
  if (serialized.length > maxStorageLength) throw new Error("Stored workspace is too large.");
  const data: unknown = JSON.parse(serialized);
  if (!object(data) || data.version !== 1 || !object(data.preferences)) throw new Error("Unknown workspace data format.");
  const { remember, currency, category } = data.preferences;
  if (typeof remember !== "boolean" || !isCurrency(currency) || (category !== "keyboard" && category !== "touchpad")) {
    throw new Error("Saved preferences could not be read.");
  }
  const preferences = { remember, currency, category } as const;
  const ranking = readRanking(catalogue, data.ranking);
  const rankingState = ranking.enabled ? { ranking } : {};
  if (!remember) return { ...emptyWorkspace, preferences, ...rankingState };
  const recent = Array.isArray(data.recent) ? [...new Set(data.recent.filter((id): id is string =>
    typeof id === "string" && modelIds.has(id)))].slice(0, 8) : [];
  const jobs = Array.isArray(data.jobs) ? data.jobs.filter((job): job is SavedJob =>
    object(job) && bounded(job.id, 100) && bounded(job.savedAt, 30) && Number.isFinite(Date.parse(job.savedAt)) &&
    bounded(job.revision, 100) && validDraft(job.draft)).slice(0, 30) : [];
  const manufacturerCounts = Object.fromEntries(object(data.manufacturerCounts) ? Object.entries(data.manufacturerCounts)
    .filter((entry): entry is [string, number] => manufacturerIds.has(entry[0]) &&
      typeof entry[1] === "number" && Number.isInteger(entry[1]) && entry[1] > 0) : []);
  return { version: 1, preferences, recent, manufacturerCounts, jobs, ...rankingState };
}

export function writeWorkspace(storage: WorkspaceStorage, workspace: Workspace): void {
  const ranking = readRanking(catalogue, workspace.ranking);
  const clean = { ...workspace, ranking: ranking.enabled ? ranking : undefined };
  const safe = workspace.preferences.remember ? clean : { ...emptyWorkspace, preferences: clean.preferences, ranking: clean.ranking };
  const serialized = JSON.stringify(safe);
  if (serialized.length > maxStorageLength) throw new Error("This workspace exceeds the local storage limit.");
  storage.setItem(workspaceKey, serialized);
}

export function rememberDevice(workspace: Workspace, modelId: string): Workspace {
  if (!workspace.preferences.remember || !modelIds.has(modelId)) return workspace;
  const model = catalogue.models.find(item => item.id === modelId);
  const manufacturer = catalogue.families.find(family => family.id === model?.familyId)?.manufacturerId;
  const counts = { ...workspace.manufacturerCounts };
  if (manufacturer) counts[manufacturer] = Math.min(9999, (counts[manufacturer] ?? 0) + 1);
  return { ...workspace, recent: [modelId, ...workspace.recent.filter(id => id !== modelId)].slice(0, 8), manufacturerCounts: counts };
}

export function saveRepair(workspace: Workspace, job: SavedJob): Workspace {
  if (!workspace.preferences.remember) throw new Error("Enable local history in Settings before saving jobs.");
  if (!validDraft(job.draft)) throw new Error("This job contains invalid data. Check its fields before saving.");
  return { ...workspace, jobs: [job, ...workspace.jobs.filter(item => item.id !== job.id)].slice(0, 30) };
}
