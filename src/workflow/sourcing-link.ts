import type { RepairDraft } from "./repair-draft.ts";

export function sourcingDraftLink(draft: Pick<RepairDraft, "modelId" | "partId" | "componentId" | "configuration">) {
  const query = new URLSearchParams({ new: "1", demoModel: draft.modelId, demoPart: draft.partId, component: draft.componentId });
  for (const [field, value] of Object.entries(draft.configuration)) if (value != null) query.set("observation-" + field, value);
  return "/account/sourcing?" + query.toString();
}
