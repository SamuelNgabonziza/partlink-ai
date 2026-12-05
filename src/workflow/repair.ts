import type { CompatibilityQuery } from "../compatibility/engine.ts";
import { createPartGraph } from "../compatibility/part-graph.ts";
import type { ReviewOrder } from "../compatibility/part-graph.ts";
import { catalogue, describeModel } from "./demo-catalogue.ts";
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

export function buildEnquiry(draft: RepairDraft): string {
  if (!draft.modelId) throw new Error("Confirm a device first.");
  const quantity = parseQuantity(draft.quantity);
  const result = evaluateDemoFit(draft);
  const part = catalogue.parts.find(item => item.id === draft.partId);
  const component = catalogue.components.find(item => item.id === draft.componentId);
  const model = catalogue.models.find(item => item.id === draft.modelId);
  const fields = model?.fields ?? [];
  const configuration = fields.flatMap(field => {
    const value = draft.configuration[field.id];
    return value ? [field.label + ": " + value] : [];
  });
  const missing = fields.filter(field => result.missingFields.includes(field.id)).map(field => field.label);
  const confirmed = result.verdict === "documented-compatible";
  const lines = [
    "SIMULATED PARTLINK ENQUIRY — training only. Do not use to order parts.",
    "",
    "Device: " + describeModel(draft.modelId),
    "Requested component: " + (component?.name ?? "Unspecified"),
    confirmed && part ? "Documented fixture part: " + part.partNumber : "Exact part: please verify before quoting.",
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

export function shareableEnquiry(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Generate or enter an enquiry first.");
  return trimmed.startsWith(enquiryBanner + "\n") ? trimmed : enquiryBanner + "\n\n" + trimmed;
}
