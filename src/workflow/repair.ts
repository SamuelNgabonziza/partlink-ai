import type { CompatibilityQuery } from "../compatibility/engine.ts";
import { createPartGraph } from "../compatibility/part-graph.ts";
import type { ReviewOrder } from "../compatibility/part-graph.ts";
import { catalogue } from "./demo-catalogue.ts";
import { parseQuantity } from "./quotation.ts";
import type { RepairDraft } from "./repair-draft.ts";

export { catalogue, describeModel } from "./demo-catalogue.ts";
export { newRepair } from "./repair-draft.ts";
export type { RepairDraft } from "./repair-draft.ts";

export const demoEvidenceDate = "2026-12-05";
let engine: ReturnType<typeof createPartGraph> | undefined;
function graph() {
  return engine ??= createPartGraph(catalogue, { asOf: demoEvidenceDate, audience: "public" });
}

export function evaluateDemoFit(query: CompatibilityQuery) {
  return graph().evaluate(query);
}

export function assessDemoFit(query: CompatibilityQuery, componentId: string, skipped?: readonly string[], order?: ReviewOrder) {
  return graph().assess(query, componentId, skipped, order);
}

export const verdictLabels = {
  "documented-compatible": "Documented compatible",
  "conditional-compatibility": "Conditional compatibility",
  "documented-mismatch": "Documented mismatch",
  "insufficient-information": "Insufficient information",
  "conflicting-evidence": "Conflicting evidence",
  "unsupported-device": "Unsupported device",
} as const;

export function buildEnquiry(draft: RepairDraft, context?: { catalogue: typeof catalogue; date: string; status: string }): string {
  if (!draft.modelId) throw new Error("Confirm a device first.");
  const quantity = parseQuantity(draft.quantity);
  const source = context?.catalogue ?? catalogue;
  const fixture = !context || context.status === "fixture";
  const result = context ? createPartGraph(source, { asOf: context.date, audience: "public" }).evaluate(draft) : evaluateDemoFit(draft);
  const part = source.parts.find(item => item.id === draft.partId);
  const component = source.components.find(item => item.id === draft.componentId);
  const model = source.models.find(item => item.id === draft.modelId);
  const fields = model?.fields ?? [];
  const configuration = fields.flatMap(field => {
    const value = draft.configuration[field.id];
    return value ? [field.label + ": " + value] : [];
  });
  const missing = fields.filter(field => result.missingFields.includes(field.id)).map(field => field.label);
  const confirmed = result.verdict === "documented-compatible";
  const lines = [
    fixture ? enquiryBanner : "PARTLINK COMPONENT ENQUIRY",
    "",
    "Device: " + (model?.name ?? "Uncatalogued device"),
    "Requested component: " + (component?.name ?? "Unspecified"),
    confirmed && part ? (fixture ? "Documented fixture part: " : "Documented part: ") + part.partNumber : "Exact part: please verify before quoting.",
    !confirmed && part ? "Candidate reference only: " + part.partNumber : "",
    "Compatibility status: " + verdictLabels[result.verdict],
    "Configuration: " + (configuration.join(", ") || "Not specified"),
    missing.length ? "Please clarify: " + missing.join(", ") : "",
    "Quantity: " + quantity,
    "Preferred area: " + (draft.location.trim() || "To be agreed"),
    draft.requirements.trim() ? "Requirements: " + draft.requirements.trim() : "",
    "",
    "Please confirm the exact part number, condition, quantity available, unit price, transport cost, and quote validity. Share a label photo with serial numbers covered if available.",
  ];
  return lines.filter((line, index) => line || index === 1 || index === lines.length - 2).join("\n");
}

export const enquiryBanner = "SIMULATED PARTLINK ENQUIRY — training only. Do not use to order parts.";

export function shareableEnquiry(text: string, fixture = true): string {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Generate or enter an enquiry first.");
  if (!fixture) return trimmed;
  return trimmed.startsWith(enquiryBanner + "\n") ? trimmed : enquiryBanner + "\n\n" + trimmed;
}
