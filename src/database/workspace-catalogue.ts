import "server-only";

import { authConfig } from "../auth/config";
import { assistantTrainingFixturesEnabled } from "../assistant/training";
import type { WorkspaceCatalogue } from "../catalogue/workspace-catalogue";
import { createCatalogueRepository } from "./catalogue";

const emptyCatalogue: WorkspaceCatalogue["catalogue"] = {
  schemaVersion: 1, revisionId: "no-reviewed-catalogue",
  revisions: [{ id: "no-reviewed-catalogue", date: "2000-01-01", summary: "No reviewed release available" }],
  manufacturers: [], families: [], models: [], variants: [], parts: [], sources: [], assertions: [],
  components: [
    { id: "keyboard-assembly", name: "Keyboard", category: "keyboard", kind: "assembly" },
    { id: "touchpad-assembly", name: "Touchpad", category: "touchpad", kind: "assembly" },
  ],
};

export async function readWorkspaceCatalogue(): Promise<WorkspaceCatalogue> {
  if (assistantTrainingFixturesEnabled()) {
    const { catalogue } = await import("../workflow/demo-catalogue");
    return { catalogue, date: "2026-12-05", status: "fixture" };
  }
  const date = new Date().toISOString().slice(0, 10);
  const config = authConfig();
  const result = config && await createCatalogueRepository(config.url, config.key).getCurrent();
  if (result && result.status === "ready") return { catalogue: result.catalogue, date, status: "reviewed" };
  return { catalogue: emptyCatalogue, date, status: result && result.status === "empty" ? "empty" : "unavailable" };
}
