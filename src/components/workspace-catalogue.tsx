"use client";

import { createContext, useContext } from "react";
import type { WorkspaceCatalogue } from "../catalogue/workspace-catalogue";

export const WorkspaceCatalogueContext = createContext<WorkspaceCatalogue | null>(null);

export function useWorkspaceCatalogue() {
  const value = useContext(WorkspaceCatalogueContext);
  if (!value) throw new Error("Workspace catalogue is missing.");
  return value;
}
