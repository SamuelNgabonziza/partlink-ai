import { z } from "zod";
import { marketplaceAnswer, marketplaceContext } from "./marketplace-contract.ts";
import { feedbackKinds, preferredConditions } from "../workflow/part-adapt.ts";

export const tasks = ["understand", "identify", "catalogue", "compatibility", "alternatives", "clarify", "offers", "estimate"] as const;
export const taskSchema = z.enum(tasks);
export const categorySchema = z.enum(["keyboard", "touchpad"]);
const id = z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);
const recordId = z.guid();
const observation = z.record(z.string().regex(/^[a-z][a-z0-9-]{0,49}$/), z.string().trim().min(1).max(100))
  .refine(value => Object.keys(value).length <= 18, "Include at most 18 observations.");
const ranking = z.object({ enabled: z.literal(true), preferredManufacturerId: z.string().max(100),
  corrections: z.record(z.string().max(420), id).refine(value => Object.keys(value).length <= 24),
  feedback: z.array(z.object({ kind: z.enum(feedbackKinds), id, model: id.optional() }).strict()).max(24).optional(),
  supplierId: recordId.optional(), condition: z.enum(preferredConditions).optional(),
  budget: z.object({ currency: z.enum(["UGX", "USD", "KES"]), minor: z.number().int().min(1).max(1_000_000_000) }).strict().optional(),
}).strict();

export const estimateInput = z.object({ currency: z.enum(["UGX", "USD", "KES"]), quantity: z.string().max(3),
  unitCost: z.string().max(18), transport: z.string().max(18), additional: z.string().max(18).optional(),
  labourCost: z.string().max(18).optional(), labourCharge: z.string().max(18).optional(), partsCharge: z.string().max(18).optional() }).strict();

const conversation = z.object({ topic: z.literal("keyboard-fault"), keyboard: z.enum(["external", "built-in"]).optional() }).strict();
const historyTurn = z.object({ question: z.string().trim().min(1).max(640), summary: z.string().trim().min(1).max(1600) }).strict();
export const assistantInput = z.object({
  conversation: conversation.optional(), marketplaceContext: marketplaceContext.optional(), sharePublicMarketplaceQuestion: z.boolean().optional(),
  history: z.array(historyTurn).max(6).optional(),
  message: z.string().trim().min(1).max(640), task: taskSchema.optional(), modelId: id.optional(), partId: id.optional(),
  privatePartId: recordId.optional(), category: categorySchema.optional(), configuration: observation.optional(),
  requestId: recordId.optional(), estimate: estimateInput.optional(), ranking: ranking.optional(),
}).strict();
export type AssistantInput = z.infer<typeof assistantInput>;
export type Task = z.infer<typeof taskSchema>;

const option = z.object({ id, label: z.string(), detail: z.string() }).strict();
export const intentOutput = z.object({ category: categorySchema.nullable(), inferred: z.boolean(), hasIdentifier: z.boolean(),
  task: taskSchema }).strict();
export const identificationOutput = z.object({ category: categorySchema.nullable(),
  models: z.array(option).max(8), parts: z.array(option).max(8), needsReview: z.boolean() }).strict();

export const discoveryOutput = z.object({ rows: z.array(z.object({ label: z.string(), model: z.string(),
  partId: id.optional(), modelId: id.optional(), privatePartId: recordId.optional(),
  source: z.enum(["synthetic", "private", "reviewed"]), personalization: z.string().optional() }).strict()).max(12), privateAvailable: z.boolean() }).strict();

const verdict = z.enum(["documented-compatible", "conditional-compatibility", "documented-mismatch",
  "insufficient-information", "conflicting-evidence", "unsupported-device"]);
const evidence = z.object({ publisher: z.string(), locator: z.string(), url: z.string().optional(), disposition: z.string() }).strict();
export const compatibilityOutput = z.object({ verdict, explanation: z.string(), provenance: z.enum(["synthetic", "reviewed", "unavailable"]),
  part: z.string().optional(), missing: z.array(z.string()).max(18), matching: z.array(z.string()).max(18),
  conflicting: z.array(z.string()).max(18), evidence: z.array(evidence).max(18) }).strict();
export const clarificationOutput = z.object({ question: z.object({ field: id, label: z.string(), options: z.array(z.string()).min(1).max(30),
  reason: z.string(), personalization: z.string().optional() }).strict().nullable() }).strict();
export const alternativesOutput = z.object({ rows: z.array(z.object({ partId: id, label: z.string(), verdict,
  reason: z.string(), evidence: z.array(evidence).max(18), personalization: z.string().optional() }).strict()).max(10), provenance: compatibilityOutput.shape.provenance }).strict();
export const offersOutput = z.object({ access: z.enum(["guest", "unavailable", "available"]), requests: z.array(z.object({
  id: recordId, model: z.string(), status: z.string(), training: z.boolean(),
}).strict()).max(12), request: recordId.optional(), training: z.boolean().optional(),
  rows: z.array(z.object({ supplier: z.string(), part: z.string(), landedMinor: z.number().int().nonnegative(),
    currency: z.enum(["UGX", "USD", "KES"]), availability: z.string(), condition: z.string(), eligibility: z.enum(["eligible", "unavailable", "selected"]),
    fit: verdict.nullable(), deliveryDays: z.number().int().nonnegative().nullable(), personalization: z.string().optional() }).strict()).max(12) }).strict();
export const estimateOutput = z.object({ currency: z.enum(["UGX", "USD", "KES"]), quantity: z.number().int().min(1).max(999),
  sourcingMinor: z.number().int().nonnegative(), costMinor: z.number().int().nonnegative(), revenueMinor: z.number().int().nonnegative(),
  profitMinor: z.number().int(), margin: z.number().nullable(), basis: z.enum(["entered", "accepted-offer"]) }).strict();

const action = z.object({ kind: z.enum(["repair-workspace", "catalogue", "private-part", "sourcing", "review-request", "history"]),
  label: z.string(), href: z.string().regex(/^\/(?!\/)/).max(1200), confirmation: z.boolean() }).strict();
export const assistantOutput = z.object({
  mode: z.enum(["local", "model-guidance"]), task: taskSchema, usedTools: z.array(taskSchema).max(4), label: z.string(), summary: z.string(),
  guidance: z.string().optional(), conversation: conversation.optional(), followUp: z.string().max(240).optional(),
  marketplace: marketplaceAnswer.optional(), marketplaceMode: z.enum(["local", "controlled", "gemini"]).optional(),
  conversationModelId: z.enum(["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]).optional(),
  marketplaceModelId: z.enum(["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]).optional(),
  intent: intentOutput.optional(), identification: identificationOutput.optional(), discovery: discoveryOutput.optional(),
  compatibility: compatibilityOutput.optional(), clarification: clarificationOutput.optional(), alternatives: alternativesOutput.optional(),
  offers: offersOutput.optional(), estimate: estimateOutput.optional(), actions: z.array(action).max(5),
}).strict();
export type AssistantResult = z.infer<typeof assistantOutput>;
export type AssistantAction = z.infer<typeof action>;
