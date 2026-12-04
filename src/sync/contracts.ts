import { catalogue } from "../workflow/demo-catalogue.ts";
import type { RepairDraft } from "../workflow/repair-draft.ts";
import { calculateQuote, isCurrency, isOfferDetails, parseMoney, parseQuantity } from "../workflow/quotation.ts";
import type { Preferences, SavedJob } from "../workflow/storage.ts";
import type { Verdict } from "../compatibility/engine.ts";

export const kinds = ["repair", "device", "preferences"] as const;
export type Kind = typeof kinds[number];
export type JobPayload = { version: 1; job: SavedJob; assessed: boolean; hadEnquiry: boolean };
export type DevicePayload = { version: 1; modelId: string };
export type PreferencePayload = { version: 1; preferences: Preferences };
export type SyncPayload = JobPayload | DevicePayload | PreferencePayload;
export type Operation = { operationId: string; kind: Kind; id: string; base: number; payload: SyncPayload | null };
export type CloudRecord = { kind: Kind; record_id: string; revision: number; payload: SyncPayload | null; updated_at: string };
export type Result = { status: "saved" | "conflict"; record: CloudRecord | null };
export type Assessment = { catalogue: string; verdict: Verdict; evidence: { source: string; locator: string }[]; provenance: "synthetic" };
export type Quotation = {
  quantity: number; currency: RepairDraft["currency"];
  lines: { kind: "part" | "shipping" | "labour" | "other"; quantity: number; costTotalMinor: number; chargeTotalMinor: number }[];
  totals: { costMinor: number; revenueMinor: number; profitMinor: number };
};
export type StoredJobPayload = JobPayload & { assessment: Assessment | null; quotation: Quotation | null };

export function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isKind(value: unknown): value is Kind {
  return kinds.some(kind => kind === value);
}

export function recordKey(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
}

export function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

export function recordRef(kind: Kind, id: string) {
  return kind + "/" + id;
}

const allowedModels = new Set(catalogue.models.map(model => model.id));
const components = new Set(catalogue.components.map(component => component.id));
const parts = new Set(catalogue.parts.map(part => part.id));
const quoteFields = ["unitCost", "transport", "additional", "labourCost", "labourCharge", "partsCharge"] as const;

// Rebuild known fields at the boundary. A guest snapshot may contain fields from older builds.
export function repairPayload(job: unknown, assessed = false, hadEnquiry = false): JobPayload {
  if (!object(job) || !recordKey(job.id) || job.revision !== catalogue.revisionId ||
      typeof job.savedAt !== "string" || !Number.isFinite(Date.parse(job.savedAt)) || !object(job.draft)) {
    throw new Error("This repair uses an unsupported catalogue or an invalid record format.");
  }
  const { draft } = job;
  const { currency, modelId, componentId, partId } = draft;
  if (!isCurrency(currency) || typeof modelId !== "string" || !allowedModels.has(modelId) ||
      typeof componentId !== "string" || !components.has(componentId) ||
      typeof partId !== "string" || (partId !== "" && !parts.has(partId)) ||
      !object(draft.configuration) || !object(draft.quote) || !Array.isArray(draft.offers) || draft.offers.length > 20) {
    throw new Error("Check the repair fields before saving to your account.");
  }
  const model = catalogue.models.find(item => item.id === modelId);
  const configuration = Object.fromEntries((model?.fields ?? []).flatMap(field => {
    const value = (draft.configuration as Record<string, unknown>)[field.id];
    return typeof value === "string" && field.values.some(option => option === value) ? [[field.id, value]] : [];
  }));
  const quantity = String(parseQuantity(String(draft.quantity ?? "")));
  const quote = {} as RepairDraft["quote"];
  for (const field of quoteFields) {
    const amount = text(draft.quote[field], 18);
    if (amount) parseMoney(amount, currency);
    quote[field] = amount;
  }
  if (Object.values(quote).every(Boolean)) calculateQuote(quote, Number(quantity), currency);
  const offers = draft.offers.map(offer => {
    if (!object(offer) || !recordKey(offer.id) || !isCurrency(offer.currency)) throw new Error("Check the manual reply fields.");
    const unitCost = text(offer.unitCost, 18);
    const transport = text(offer.transport, 18);
    parseMoney(unitCost, offer.currency);
    parseMoney(transport, offer.currency);
    const simulated = offer.simulated === true;
    const details = isOfferDetails(offer.details) ? offer.details : undefined;
    const partId = details && simulated && parts.has(details.partId) ? details.partId : "";
    return { id: offer.id, supplier: text(offer.supplier, 80), unitCost, transport, note: "", simulated, currency: offer.currency,
      ...(details ? { details: { partId, availability: details.availability, condition: details.condition,
        evidence: partId ? details.evidence : "none" as const } } : {}) };
  });
  const selectedOfferId = offers.find(offer => offer.id === draft.selectedOfferId)?.id ?? "";
  return {
    version: 1, assessed, hadEnquiry: hadEnquiry || (typeof draft.enquiry === "string" && Boolean(draft.enquiry.trim())),
    job: { id: job.id, revision: job.revision, savedAt: new Date(job.savedAt).toISOString(),
      draft: { modelId, componentId, partId, configuration, quantity, currency, quote, offers, selectedOfferId,
        location: "", requirements: text(draft.requirements, 600), enquiry: "" } },
  };
}

function text(value: unknown, size: number) {
  if (typeof value !== "string" || value.length > size) throw new Error("A workspace field is invalid.");
  if (/data:image\/|-----BEGIN|sb_secret_|sbp_[a-z0-9]+|bearer\s+\S+|eyJ[\w-]+\.[\w-]+\.|(?:password|token|secret)\s*[:=]|\S+@\S+\.\S+/i.test(value)) {
    throw new Error("Remove contact details, credentials and image data before saving.");
  }
  return value.trim();
}

export function readOperation(value: unknown): Operation {
  if (!object(value) || !uuid(value.operationId) || !isKind(value.kind) ||
      !recordKey(value.id) || typeof value.base !== "number" || !Number.isInteger(value.base) ||
      value.base < 0 || value.base >= 2147483647) throw new Error("Invalid workspace change.");
  const { operationId, kind, id, base } = value;
  return { operationId, kind, id, base, payload: value.payload === null ? null : readPayload(kind, id, value.payload) };
}

export function readPayload(kind: Kind, id: string, payload: unknown): SyncPayload {
  if (!object(payload) || payload.version !== 1) throw new Error("Unsupported workspace format.");
  if (kind === "repair") {
    const repair = repairPayload(payload.job, payload.assessed === true, payload.hadEnquiry === true);
    if (repair.job.id === id) return repair;
  }
  if (kind === "device" && id === payload.modelId && allowedModels.has(id)) return { version: 1, modelId: id };
  if (kind === "preferences" && id === "defaults" && object(payload.preferences)) {
    const { currency, category, remember } = payload.preferences;
    if (isCurrency(currency) && (category === "keyboard" || category === "touchpad") && typeof remember === "boolean") {
      return { version: 1, preferences: { currency, category, remember } };
    }
  }
  throw new Error("Invalid workspace record.");
}
