import { demoCatalogue } from "../../data/catalogue/demo.v1.ts";

export const catalogue = demoCatalogue;

export function describeModel(modelId: string): string {
  return catalogue.models.find(model => model.id === modelId)?.name ?? "Uncatalogued device";
}
