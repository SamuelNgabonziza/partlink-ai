import type { AssistantInput } from "./contracts.ts";

export function asksForFitEvidence(message: string) {
  const text = message.trim();
  return /^(?:evidence|sources?|citations|references)\s*[?.!]*$/i.test(text) ||
    /\b(?:what|which|show|see|cite|where|can you|is there|why|how)\b.{0,100}\b(?:evidence|sources?|citations?|references?|documentation)\b/i.test(text) ||
    /\b(?:why (?:does (?:it|this|that) fit|is (?:it|this|that) (?:compatible|incompatible))|how do (?:you|we|i) know (?:it|this|that) fits?)\b/i.test(text);
}

export function isFitEvidenceFollowUp(input: AssistantInput) {
  return !input.task && !input.requestId && !input.estimate &&
    Boolean(input.privatePartId || (input.modelId && input.partId)) && asksForFitEvidence(input.message) &&
    (!/\b(?:marketplace|supplier|price|budget)\b/i.test(input.message) || /\b(?:fit|fits|compatib\w*)\b/i.test(input.message));
}
