import type { User } from "@supabase/supabase-js";
import { experience, type Experience } from "./input";

export const experienceLabels = {
  consumer: "Consumer",
  technician: "Technician",
  supplier: "Supplier",
} as const satisfies Record<Experience, string>;

export function workspaceIdentity(user: User, displayName?: string | null) {
  const preference = experience(user.user_metadata.account_experience);
  return {
    name: displayName?.trim() || "Your account",
    accountType: preference ? experienceLabels[preference] : null,
  };
}

export type WorkspaceIdentity = ReturnType<typeof workspaceIdentity>;
