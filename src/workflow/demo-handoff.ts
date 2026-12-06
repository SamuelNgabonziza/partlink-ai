import { catalogue, evaluateDemoFit, newRepair } from "./repair.ts";
import type { Configuration } from "../catalogue/types.ts";

export function demoHandoffLink(modelId: string, partId: string, configuration: Configuration) {
  const query = new URLSearchParams({ demoModel: modelId, demoPart: partId });
  for (const [field, value] of Object.entries(configuration)) if (value !== null) query.set("observation-" + field, value);
  return "/account/workspace?" + query.toString() + "#repair/sourcing";
}

export function readDemoHandoff(query: Record<string, string | string[] | undefined>) {
  const { demoModel: modelId, demoPart: partId } = query;
  if (typeof modelId !== "string" || typeof partId !== "string") return;
  const model = catalogue.models.find(item => item.id === modelId);
  const part = catalogue.parts.find(item => item.id === partId);
  if (!model || !part) return;
  const configuration: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) {
    if (!key.startsWith("observation-")) continue;
    const field = model.fields.find(item => item.id === key.slice("observation-".length));
    if (!field || typeof value !== "string" || !field.values.includes(value)) return;
    configuration[field.id] = value;
  }
  if (evaluateDemoFit({ modelId, partId, configuration }).verdict !== "documented-compatible") return;
  return { ...newRepair(), modelId, partId, componentId: part.componentId, configuration };
}
