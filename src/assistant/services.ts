import type { AssistantInput, Task } from "./contracts.ts";
import type { Catalogue } from "../catalogue/types.ts";
import type { PrivatePartSummary } from "../catalogue/import-contract.ts";
import { evidenceForImport } from "../catalogue/import-evidence.ts";
import { createPartGraph, nextStep } from "../compatibility/part-graph.ts";
import { catalogue } from "../workflow/demo-catalogue.ts";
import { demoEvidenceDate } from "../workflow/repair.ts";
import { identifyCandidates } from "../workflow/identification.ts";
import { orderPersonalOffers, partSignal, readRanking, rerankTies } from "../workflow/part-adapt.ts";
import { calculateQuote, isCurrency, parseQuantity } from "../workflow/quotation.ts";
import { offerRankingContext, quoteFromReply, rankSourcingOffers } from "../workflow/reverse-sourcing.ts";
import type { ComponentRequest, SupplierReply } from "../workflow/reverse-sourcing.ts";
import { sourcingDraftLink } from "../workflow/sourcing-link.ts";
import type { AssistantAction } from "./contracts.ts";

type Reviewed = { catalogue: Catalogue; date: string };
export type AccountReads = {
  displayName?: string;
  accountType?: "consumer" | "technician" | "supplier";
  canManageInventory?: boolean;
  canCreateRequest: boolean;
  search(query: string, signal: AbortSignal): Promise<PrivatePartSummary[]>;
  part(id: string, signal: AbortSignal): Promise<PrivatePartSummary | null>;
  requests(signal: AbortSignal): Promise<ComponentRequest[]>;
  request(id: string, signal: AbortSignal): Promise<{ request: ComponentRequest; offers: SupplierReply[]; reviewed?: Reviewed | undefined } | null>;
  reviewed(signal: AbortSignal): Promise<Reviewed | undefined>;
};
export type AssistantSession = { signal: AbortSignal; account?: AccountReads; reviewedOnly?: boolean; reviewed?: AccountReads["reviewed"] };

const demo = { catalogue, date: demoEvidenceDate };
const engines = new WeakMap<Catalogue, { date: string; engine: ReturnType<typeof createPartGraph> }>();
function graphFor(review: Reviewed) {
  const existing = engines.get(review.catalogue);
  if (existing?.date === review.date) return existing.engine;
  const engine = createPartGraph(review.catalogue, { asOf: review.date, audience: "public" });
  engines.set(review.catalogue, { engine, date: review.date });
  return engine;
}

async function source(session: AssistantSession) {
  return session.reviewedOnly ? await (session.reviewed ?? session.account?.reviewed)?.(session.signal) : demo;
}

function identify(input: AssistantInput, review: Reviewed | undefined) {
  return review ? identifyCandidates(review.catalogue, input.message, { ranking: readRanking(review.catalogue, input.ranking) }) : undefined;
}

export async function understandRepair(input: AssistantInput, session: AssistantSession) {
  const text = input.message.toLowerCase();
  const hasContext = Boolean(input.modelId || input.privatePartId);
  let task: Task = "identify";
  if (input.estimate || /\b(estimate|quotation|quote|calculate the cost|repair cost)\b/.test(text)) task = "estimate";
  else if (input.requestId || /\b(offer comparison|compare (?:my |the )?(?:offers?|suppliers?)|supplier (?:offers?|replies|requests?))\b/.test(text)) task = "offers";
  else if (hasContext && /\b(alternatives?|other parts?|another part|substitutes?)\b/.test(text)) task = "alternatives";
  else if (hasContext && /\b(clarif\w*|what should i check|which detail)\b/.test(text)) task = "clarify";
  else if (hasContext && /\b(fit|compatib\w*|work with|works with)\b/.test(text)) task = "compatibility";
  else if (/\b(catalogue|catalog|find (?:a |the |my )?(?:part|replacement)|look up a part)\b/.test(text)) task = "catalogue";
  const found = session.reviewedOnly ? undefined : identify(input, await source(session));
  return { task, category: found?.category ?? null, inferred: Boolean(found?.inferredCategory), hasIdentifier: Boolean(found && (found.models.length || found.parts.length)) };
}

export async function identifyDevice(input: AssistantInput, session: AssistantSession) {
  const found = identify(input, await source(session));
  if (!found) return { category: null, needsReview: true, models: [], parts: [] };
  return { category: found.category, needsReview: found.needsReview || found.ambiguous,
    models: found.models.slice(0, 8).map(item => ({ id: item.id, label: item.label, detail: item.learned === "correction" ? "Ranked using your confirmed correction" :
      item.learned === "confirmed" ? "Previously confirmed device" : item.learned === "preference" ? "Matches your manufacturer preference" : "Confirm the printed model" })),
    parts: found.partMatches.slice(0, 8).map(({ part, personalization }) => ({ id: part.id, label: part.partNumber, detail: personalization.reason || part.name })) };
}

export async function discoverCatalogue(input: AssistantInput, session: AssistantSession) {
  const review = await source(session);
  const found = identify(input, review);
  const current = review?.catalogue;
  const model = current?.models.find(item => item.id === input.modelId);
  const models = new Set(model ? [model.id] : found?.models.map(item => item.id) ?? []);
  const partModels = new Map<string, string>();
  for (const assertion of current?.assertions ?? []) {
    const modelId = current?.variants.find(variant => variant.id === assertion.variantId)?.modelId;
    if (modelId && models.has(modelId)) partModels.set(assertion.partId, modelId);
  }
  const personal = readRanking(current ?? catalogue, input.ranking);
  const matches = new Set(found?.parts.map(part => part.id));
  const candidates = (current?.parts ?? []).filter(part => matches.has(part.id) || partModels.has(part.id))
    .map(part => ({ part, relevance: String(matches.has(part.id)), signal: partSignal(personal, model?.id ?? partModels.get(part.id), part.id) }));
  const ranked = candidates.some(row => row.signal.score) ? rerankTies(candidates, row => row.relevance, row => row.signal.score) : candidates;
  const publicRows = ranked.slice(0, 6)
    .map(({ part, signal }) => ({ label: part.partNumber, model: current?.models.find(item => item.id === partModels.get(part.id))?.name ?? "Confirm device model",
      partId: part.id, modelId: partModels.get(part.id), source: session.reviewedOnly ? "reviewed" as const : "synthetic" as const, personalization: signal.reason || undefined }));
  const privateRows = session.account ? (await session.account.search(input.message, session.signal)).filter(row => !session.reviewedOnly || row.rights !== "synthetic") : [];
  return { privateAvailable: Boolean(session.account), rows: [...privateRows.slice(0, 6).map(row => ({
    label: row.partNumber, model: row.model, privatePartId: row.id, source: "private" as const,
  })), ...publicRows] };
}

type Fit = ReturnType<ReturnType<typeof createPartGraph>["assess"]>;
const empty = { verdict: "insufficient-information" as const, provenance: "unavailable" as const,
  explanation: "Confirm a device model and replacement before asking for a compatibility decision.",
  matching: [], conflicting: [], missing: [], evidence: [] };

async function check(input: AssistantInput, session: AssistantSession) {
  if (input.privatePartId) {
    const record = await session.account?.part(input.privatePartId, session.signal);
    if (!record || (session.reviewedOnly && record.rights === "synthetic")) return null;
    const review = record.rights === "synthetic" ? demo : await session.account?.reviewed(session.signal);
    const evidence = review && evidenceForImport(record, review.catalogue);
    if (!evidence || !review) return null;
    const graphCatalogue = evidence.catalogue;
    // Private listing claims never provide configuration values or evidence for this decision.
    const assessment = graphFor({ catalogue: graphCatalogue, date: review.date }).assess({ modelId: evidence.modelId,
      partId: evidence.partId, configuration: input.configuration ?? {} }, evidence.componentId);
    return { assessment, part: record.partNumber, provenance: record.rights === "synthetic" ? "synthetic" as const : "reviewed" as const };
  }
  const review = await source(session);
  const part = review?.catalogue.parts.find(item => item.id === input.partId);
  if (!input.modelId || !part || !review) return null;
  const ranking = readRanking(review.catalogue, input.ranking);
  return { assessment: graphFor(review).assess({ modelId: input.modelId, partId: part.id,
    configuration: input.configuration ?? {} }, part.componentId, [], {
    part: id => partSignal(ranking, input.modelId, id).score,
    question: id => Boolean(ranking.feedback?.some(row => row.kind === "question" && row.id === id && row.model === input.modelId)),
  }), part: part.partNumber, provenance: session.reviewedOnly ? "reviewed" as const : "synthetic" as const };
}

function references(fit: Fit["decision"], synthetic: boolean) {
  return fit.evidence.flatMap(row => row.citations.map(item => ({ publisher: item.source.title, locator: item.locator,
    url: !synthetic && /^https:\/\//i.test(item.source.url) ? item.source.url : undefined,
    disposition: row.disposition }))).slice(0, 18);
}

export async function explainCompatibility(input: AssistantInput, session: AssistantSession) {
  const result = await check(input, session);
  if (!result) return input.privatePartId ? { ...empty, explanation: "No independently reviewed evidence is available for this selection." } : empty;
  const { assessment, part, provenance } = result;
  const label = (field: string) => assessment.fields.find(item => item.id === field)?.label ?? field;
  return { part, provenance, verdict: assessment.decision.verdict, explanation: assessment.decision.explanation,
    missing: [...new Set([...assessment.decision.missingFields, ...assessment.decision.invalidFields])].slice(0, 18).map(label),
    matching: assessment.constraints.matched.slice(0, 18).map(item => label(item.fieldId) + " · " + item.value),
    conflicting: assessment.constraints.conflicting.slice(0, 18).map(item => label(item.fieldId) + " · " + item.value),
    evidence: references(assessment.decision, provenance === "synthetic") };
}

export async function findAlternatives(input: AssistantInput, session: AssistantSession) {
  const result = await check(input, session);
  if (!result) return { rows: [], provenance: "unavailable" as const };
  const ranking = readRanking(catalogue, input.ranking);
  return { provenance: result.provenance, rows: result.assessment.alternatives.slice(0, 10).map(({ part, fit }) => ({
    partId: part.id, label: part.partNumber, verdict: fit.verdict, reason: nextStep[fit.verdict],
    evidence: references(fit, result.provenance === "synthetic"),
    personalization: !input.privatePartId ? partSignal(ranking, input.modelId, part.id).reason || undefined : undefined,
  })) };
}

export async function nextClarification(input: AssistantInput, session: AssistantSession) {
  const question = (await check(input, session))?.assessment.question;
  if (!question) return { question: null };
  return { question: { field: question.field.id, label: question.field.label, options: [...question.field.values].slice(0, 30),
    reason: question.distinguishes ? "This detail helps distinguish the remaining reviewed candidates." : "The reviewed evidence depends on this detail.",
    personalization: question.personalized ? "Previously answered for this model" : undefined } };
}

export async function compareOffers(input: AssistantInput, session: AssistantSession) {
  const none = { requests: [], rows: [] };
  if (!session.account) return { access: "guest" as const, ...none };
  if (!input.requestId) return { access: "available" as const, ...none,
    requests: (await session.account.requests(session.signal)).filter(row => !session.reviewedOnly || !row.training).slice(0, 12).map(row => ({ id: row.id, model: row.device_model, status: row.status, training: row.training })) };
  const result = await session.account.request(input.requestId, session.signal);
  if (!result || (session.reviewedOnly && result.request.training)) return { access: "unavailable" as const, ...none };
  const baseline = rankSourcingOffers(result.request, result.offers, result.reviewed);
  const rows = orderPersonalOffers(baseline.map(offerRankingContext), readRanking(catalogue, input.ranking)).slice(0, 12)
    .map(({ index, preference }) => ({ row: baseline[index]!, preference })).flatMap(({ row, preference }) => !isCurrency(row.offer.currency) ? [] : [{
    supplier: row.offer.supplier_label ?? "Supplier", part: row.offer.offered_part ?? "Unspecified part", landedMinor: row.total,
    currency: row.offer.currency, availability: row.offer.availability, condition: row.offer.condition,
    eligibility: row.canQuote ? "selected" as const : row.canChoose ? "eligible" as const : "unavailable" as const,
    fit: row.fit?.decision.verdict ?? null, deliveryDays: row.offer.delivery_days,
    personalization: preference.reason || undefined,
  }]);
  return { access: "available" as const, request: result.request.id, training: result.request.training, requests: [], rows };
}

export async function estimateRepair(input: AssistantInput, session: AssistantSession) {
  const values = input.estimate;
  let model = values ? { currency: values.currency, quantity: values.quantity, quote: {
    unitCost: values.unitCost, transport: values.transport, additional: values.additional ?? "0", labourCost: values.labourCost ?? "0",
    labourCharge: values.labourCharge ?? "0", partsCharge: values.partsCharge ?? "0",
  } } : null;
  if (input.requestId && !values) {
    const authorized = await session.account?.request(input.requestId, session.signal);
    const accepted = authorized && (!session.reviewedOnly || !authorized.request.training) && rankSourcingOffers(authorized.request, authorized.offers, authorized.reviewed).find(row => row.canQuote);
    if (authorized && accepted) {
      const draft = quoteFromReply(authorized.request, accepted.offer);
      model = { ...draft, quote: { ...draft.quote, partsCharge: "0" } };
    }
  }
  if (!model) return null;
  const quantity = parseQuantity(model.quantity);
  const totals = calculateQuote(model.quote, quantity, model.currency);
  return { currency: model.currency, quantity, sourcingMinor: totals.sourcing, costMinor: totals.cost, revenueMinor: totals.revenue,
    profitMinor: totals.profit, margin: totals.margin, basis: values ? "entered" as const : "accepted-offer" as const };
}

export function nextActions(input: AssistantInput, session: AssistantSession, documentedFit = false): AssistantAction[] {
  const root = session.account ? "/account/workspace" : "/guest";
  const actions: AssistantAction[] = [{ kind: "repair-workspace", label: "Open repair workspace", href: root + "#repair/identify", confirmation: false }];
  if (session.account) {
    actions.push({ kind: "catalogue", label: "Open CatalogAI", href: "/account/catalogue", confirmation: false });
    const part = catalogue.parts.find(item => item.id === input.partId);
    const model = catalogue.models.find(item => item.id === input.modelId);
    if (!session.reviewedOnly && session.account.canCreateRequest && documentedFit && model && part) {
      const configuration = Object.fromEntries(model.fields.flatMap(field => {
        const value = input.configuration?.[field.id];
        return value && field.values.includes(value) ? [[field.id, value]] : [];
      }));
      actions.push({ kind: "review-request", label: "Review a sourcing draft", confirmation: true,
        href: sourcingDraftLink({ modelId: model.id, partId: part.id, componentId: part.componentId, configuration }) });
    }
    actions.push({ kind: "sourcing", label: "Open PartRadar requests", href: "/account/sourcing", confirmation: false });
    actions.push({ kind: "history", label: "Open account History", href: root + "#history", confirmation: false });
  }
  return actions;
}
