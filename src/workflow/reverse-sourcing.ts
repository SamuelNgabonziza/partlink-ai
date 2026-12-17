import { evidenceForImport } from "../catalogue/import-evidence.ts";
import { cleanText, identifierKey } from "../catalogue/import-contract.ts";
import type { PrivatePartSummary } from "../catalogue/import-contract.ts";
import { localImportIntelligence } from "../catalogue/import-intelligence.ts";
import type { Catalogue, Configuration } from "../catalogue/types.ts";
import { createPartGraph } from "../compatibility/part-graph.ts";
import type { Database } from "../database/database.generated.ts";
import { currencies, isCurrency, parseMoney, parseQuantity } from "./quotation.ts";
import type { Currency } from "./quotation.ts";
import { newRepair } from "./repair-draft.ts";

export type ComponentRequest = Database["public"]["Tables"]["sourcing_requests"]["Row"];
export type SupplierReply = Database["public"]["Tables"]["supplier_offers"]["Row"];
export const shareableOfferFields = ["hardware-revision", "connector", "width-mm", "height-mm", "layout", "backlight", "voltage", "current", "power"] as const;
export type SourcingHistoryEntry = {
  requestId: string; model: string; partNumber: string; currency: Currency; sourcingMinor: number; training: boolean;
};

type AcceptedTerms = Pick<SupplierReply, "request_id" | "offered_part" | "unit_price_minor" | "transport_minor" | "currency">;
type AcceptedRequest = Pick<ComponentRequest, "id" | "device_model" | "training" | "quantity">;

export function sourcingHistoryEntries(offers: readonly AcceptedTerms[], requests: readonly AcceptedRequest[]): SourcingHistoryEntry[] {
  const byId = new Map(requests.map(request => [request.id, request]));
  return offers.flatMap(offer => {
    const request = byId.get(offer.request_id);
    if (!request || !offer.offered_part || !isCurrency(offer.currency)) return [];
    const sourcingMinor = offer.unit_price_minor * request.quantity + offer.transport_minor;
    if (!Number.isSafeInteger(sourcingMinor)) return [];
    return [{ requestId: request.id, model: request.device_model, partNumber: offer.offered_part,
      currency: offer.currency, sourcingMinor, training: request.training }];
  });
}
type PartIdentity = { manufacturer: string; partNumber: string };
type ReviewedContext = { catalogue: Catalogue; date: string };

export function shareableSpecifications(value: unknown): Record<string, string> {
  if (!value || Array.isArray(value) || typeof value !== "object") return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

export function offerFieldsFor(request: ComponentRequest, part: PrivatePartSummary) {
  const required = shareableSpecifications(request.specifications);
  return shareableOfferFields.flatMap(field => Object.hasOwn(required, field) && Object.hasOwn(part.attributes, field)
    ? [{ field, value: part.attributes[field]! }] : []);
}

export function assessSourcingPart(request: ComponentRequest, part: PartIdentity, reviewed?: ReviewedContext) {
  if (!reviewed) return null;
  const evidence = evidenceForImport({ ...part, model: request.device_model, category: request.component }, reviewed.catalogue);
  if (!evidence) return null;
  const specifications = shareableSpecifications(request.specifications);
  const configuration: Configuration = Object.fromEntries(evidence.fields.filter(field => Object.hasOwn(specifications, field.id))
    .map(field => [field.id, specifications[field.id]!]));
  return createPartGraph(evidence.catalogue, { asOf: reviewed.date, audience: "public" }).assess({
    modelId: evidence.modelId, partId: evidence.partId, configuration,
  }, evidence.componentId);
}

export function blockedByEvidence(verdict?: string) {
  return verdict === "documented-mismatch" || verdict === "conflicting-evidence";
}

function opposed(fit: ReturnType<typeof assessSourcingPart>) {
  return blockedByEvidence(fit?.decision.verdict) || Boolean(fit?.decision.evidence.some(item => item.disposition === "opposes"));
}

interface Requirements {
  confirmed: number;
  missing: string[];
  conflicts: string[];
}

function compareSpecifications(request: ComponentRequest, attributes: Record<string, string>, fit: ReturnType<typeof assessSourcingPart>): Requirements {
  const required = shareableSpecifications(request.specifications);
  const documented = new Set(fit?.constraints.matched.map(item => item.fieldId));
  const missing: string[] = [];
  const conflicts: string[] = [];
  let confirmed = 0;
  for (const [field, expected] of Object.entries(required)) {
    const claim = attributes[field];
    if (claim && claim.toLowerCase() !== expected.toLowerCase()) conflicts.push(field);
    else if (claim || documented.has(field)) confirmed++;
    else missing.push(field);
  }
  return { confirmed, missing, conflicts };
}

const fitOrder: Record<string, number> = { "documented-compatible": 0, "conditional-compatibility": 1 };

export function suggestSupplierParts(request: ComponentRequest, parts: PrivatePartSummary[], query: string, reviewed?: ReviewedContext) {
  const inScope = parts.filter(part => (part.rights === "synthetic") === request.training &&
    (part.category === request.component || part.category.startsWith(request.component + " ")));
  const deduped = new Map<string, PrivatePartSummary>();
  for (const term of query.trim() ? [query] : [request.part_number ?? "", request.device_model]) {
    for (const { part } of localImportIntelligence.search(inScope, term)) deduped.set(part.id, part);
  }
  // Reviewed alternatives can have a different model alias in a supplier's list.
  if (!query.trim() && reviewed && request.manufacturer && request.part_number) {
    const graph = assessSourcingPart(request, { manufacturer: request.manufacturer, partNumber: request.part_number }, reviewed);
    const alternatives = new Set(graph?.alternatives.map(({ part }) => identifierKey(part.partNumber)));
    for (const part of inScope) if (alternatives.has(identifierKey(part.partNumber))) deduped.set(part.id, part);
  }
  return [...deduped.values()].map(part => {
    const fit = assessSourcingPart(request, part, reviewed);
    return { part, fit, checks: compareSpecifications(request, part.attributes, fit) };
  }).filter(row => !opposed(row.fit)).sort((left, right) =>
    (fitOrder[left.fit?.decision.verdict ?? ""] ?? 2) - (fitOrder[right.fit?.decision.verdict ?? ""] ?? 2) ||
    left.checks.conflicts.length - right.checks.conflicts.length || right.checks.confirmed - left.checks.confirmed).slice(0, 12);
}

const availabilityOrder: Record<string, number> = { "in-stock": 0, backorder: 1, unknown: 2, "out-of-stock": 3 };
const conditionOrder: Record<string, number> = { new: 0, refurbished: 1, used: 2, unspecified: 3 };

export function rankSourcingOffers(request: ComponentRequest, offers: readonly SupplierReply[], reviewed?: ReviewedContext, now = Date.now()) {
  return offers.filter(offer => offer.offered_part && offer.offered_manufacturer).map(offer => {
    const fit = assessSourcingPart(request, { manufacturer: offer.offered_manufacturer!, partNumber: offer.offered_part! }, reviewed);
    const checks = compareSpecifications(request, shareableSpecifications(offer.offered_specifications), fit);
    const total = offer.unit_price_minor * request.quantity + offer.transport_minor;
    const fitBlocked = opposed(fit) || checks.conflicts.length > 0;
    const expired = Boolean(offer.expires_at && Date.parse(offer.expires_at) <= now);
    const live = offer.status === "active" && offer.currency === request.quote_currency && Boolean(offer.expires_at && !expired);
    const canChoose = !fitBlocked && live && offer.response === "pending" && offer.quantity >= request.quantity && offer.availability !== "out-of-stock";
    return { offer, fit, checks, total, expired, canChoose, canQuote: !fitBlocked && live && offer.response === "accepted",
      withinBudget: request.budget_minor === null || total <= request.budget_minor };
  }).sort((a, b) => Number(b.canChoose) - Number(a.canChoose) ||
    (fitOrder[a.fit?.decision.verdict ?? ""] ?? 2) - (fitOrder[b.fit?.decision.verdict ?? ""] ?? 2) ||
    b.checks.confirmed - a.checks.confirmed || (availabilityOrder[a.offer.availability] ?? 4) - (availabilityOrder[b.offer.availability] ?? 4) ||
    Number(b.withinBudget) - Number(a.withinBudget) || a.total - b.total ||
    (conditionOrder[a.offer.condition] ?? 4) - (conditionOrder[b.offer.condition] ?? 4) ||
    (a.offer.delivery_days ?? Infinity) - (b.offer.delivery_days ?? Infinity) || (a.offer.id ?? "").localeCompare(b.offer.id ?? ""));
}

export function offerRankingContext(row: ReturnType<typeof rankSourcingOffers>[number]) {
  return {
    eligible: row.canChoose, supplierId: row.offer.supplier_id, total: row.total, condition: row.offer.condition, currency: row.offer.currency,
    group: [row.canChoose, fitOrder[row.fit?.decision.verdict ?? ""] ?? 2, row.checks.confirmed,
      availabilityOrder[row.offer.availability] ?? 4, row.withinBudget].join("/"),
  };
}

export function currencyAmount(minor: number, currency: Currency) {
  return (minor / 10 ** currencies[currency]).toFixed(currencies[currency]);
}

export function quoteFromReply(request: Pick<ComponentRequest, "quote_currency" | "quantity">,
  offer: Pick<SupplierReply, "currency" | "unit_price_minor" | "transport_minor">) {
  if (!isCurrency(request.quote_currency) || request.quote_currency !== offer.currency) throw new Error("Offer currency does not match the request.");
  const draft = newRepair(request.quote_currency);
  draft.quantity = String(request.quantity);
  draft.quote.unitCost = currencyAmount(offer.unit_price_minor, draft.currency);
  draft.quote.transport = currencyAmount(offer.transport_minor, draft.currency);
  return draft;
}

export function specLines(input: string) {
  const rows: [string, string][] = [];
  if (input.length > 2200) throw new Error("The specifications are too long.");
  for (const line of input.split(/\r?\n/).filter(value => value.trim())) {
    const separator = line.indexOf("=");
    const key = line.slice(0, separator).trim().toLowerCase().replaceAll(/\s+/g, "-");
    if (separator < 1 || !/^[a-z][a-z0-9-]{0,49}$/.test(key) || rows.some(([field]) => field === key)) {
      throw new Error("Enter one distinct specification per line, for example connector=wide.");
    }
    const value = cleanText(line.slice(separator + 1), 100);
    if (!value) throw new Error("Enter a value for each specification.");
    rows.push([key, value]);
  }
  if (rows.length > 18) throw new Error("Include at most 18 specifications.");
  return Object.fromEntries(rows);
}

export function amountWithinLimit(input: string, currency: Currency) {
  const value = parseMoney(input, currency);
  if (value > 900_000_000_000) throw new Error("Enter an amount within the supported limit.");
  return value;
}

export type SourcingCommand = { requestId: string; confirmed: true } & (
  { action: "create"; manufacturer: string; model: string; partNumber: string; component: "keyboard" | "touchpad"; scope: string;
    location: string; quantity: number; specifications: Record<string, string>; budgetMinor: number | null; currency: Currency; training: boolean } |
  { action: "invite" | "revoke"; supplierId: string } |
  { action: "submit"; catalogueId: string; quantity: number; availability: string; condition: string; unitMinor: number;
    transportMinor: number; deliveryDays: number | null; validDays: number; evidenceNote: string; version: string | null; sharedFields: string[] } |
  { action: "withdraw-offer"; version: string } |
  { action: "accept" | "reject"; offerId: string; version: string } |
  { action: "cancel" }
);

export function readSourcingCommand(form: FormData, currency?: string): SourcingCommand {
  const text = (name: string, length: number, required = true) => {
    const value = cleanText(form.get(name) ?? "", length);
    if (required && !value) throw new Error("Complete the required sourcing fields.");
    return value;
  };
  const id = (field: string) => {
    const value = text(field, 36);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) throw new Error("Enter a valid request or supplier code.");
    return value;
  };
  if (form.get("confirmed") !== "yes") throw new Error("Confirm before changing or sharing a request.");
  const base = { requestId: id("requestId"), confirmed: true as const };
  const action = form.get("action");
  if (action === "create") {
    const money = form.get("currency");
    const component = form.get("component");
    if (!isCurrency(money) || (component !== "keyboard" && component !== "touchpad")) throw new Error("Choose a component and currency.");
    const budget = text("budget", 18, false);
    return { ...base, action, manufacturer: text("manufacturer", 160), model: text("model", 160), partNumber: text("partNumber", 120, false),
      component, scope: text("scope", 1200), location: text("location", 120, false), quantity: parseQuantity(text("quantity", 3)),
      specifications: specLines(String(form.get("specifications") ?? "")), budgetMinor: budget ? amountWithinLimit(budget, money) : null,
      currency: money, training: form.get("training") === "yes" };
  }
  if (action === "invite" || action === "revoke") return { ...base, action, supplierId: id("supplierId") };
  if (action === "accept" || action === "reject") return { ...base, action, offerId: id("offerId"), version: text("version", 40) };
  if (action === "withdraw-offer") return { ...base, action, version: text("version", 40) };
  if (action === "cancel") return { ...base, action };
  if (action === "submit" && isCurrency(currency)) {
    const days = text("deliveryDays", 3, false);
    const deliveryDays = days === "" ? null : Number(days);
    const validDays = parseQuantity(text("validDays", 2));
    const availability = text("availability", 20);
    const condition = text("condition", 20);
    const selected = form.getAll("sharedField");
    const sharedFields = shareableOfferFields.filter(field => selected.includes(field));
    if (sharedFields.length !== selected.length) throw new Error("Select only the specifications you want to share.");
    if ((deliveryDays !== null && (!/^\d+$/.test(days) || deliveryDays > 365)) || validDays > 30 ||
        !Object.hasOwn(availabilityOrder, availability) || !Object.hasOwn(conditionOrder, condition)) throw new Error("Check stock, condition and delivery details.");
    return { ...base, action, catalogueId: id("catalogueId"), quantity: parseQuantity(text("quantity", 3)), availability, condition,
      unitMinor: amountWithinLimit(text("unitCost", 18), currency), transportMinor: amountWithinLimit(text("transport", 18), currency),
      deliveryDays, validDays, evidenceNote: text("evidenceNote", 400, false), version: text("version", 40, false) || null, sharedFields };
  }
  throw new Error("This sourcing action is unavailable.");
}
