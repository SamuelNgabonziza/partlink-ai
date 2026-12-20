import { createPartGraph } from "../compatibility/part-graph.ts";
import type { Catalogue } from "./types.ts";

export type WorkspaceCatalogue = {
  catalogue: Catalogue;
  date: string;
  status: "reviewed" | "empty" | "unavailable" | "fixture";
};

export function modelLabel(catalogue: Catalogue, id: string) {
  return catalogue.models.find(model => model.id === id)?.name ?? "Uncatalogued device";
}

export function workspaceGraph({ catalogue, date }: WorkspaceCatalogue) {
  return createPartGraph(catalogue, { asOf: date, audience: "public" });
}
