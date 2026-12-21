"use server";

import { evaluationNotice, frontierEvaluation } from "../../../auth/frontier-evaluation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assistantTrainingFixturesEnabled } from "../../../assistant/training";
import { accountProfile, requireAccount } from "../../../auth/server";
import { executeSourcingCommand, readRequest } from "../../../database/reverse-sourcing";
import { readSourcingCommand } from "../../../workflow/reverse-sourcing";
import { uuid } from "../../../sync/contracts";

export async function changeSourcing(_previous: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (frontierEvaluation() && form.get("action") !== "create") return { error: evaluationNotice };
  const { auth, user } = await requireAccount();
  if (form.get("actor") !== user.id) return { error: "Your account changed. Reopen the sourcing workspace." };
  const profile = await accountProfile(auth.client, user);
  const supplierAction = form.get("action") === "submit" || form.get("action") === "withdraw-offer";
  if (!profile?.roles.includes(supplierAction ? "supplier" : "technician") || (supplierAction && !profile.supplierProfile)) {
    return { error: "This sourcing action requires an authorized account." };
  }
  let requestId: string;
  try {
    const target = form.get("requestId");
    if (!uuid(target)) return { error: "This request identifier is invalid." };
    const request = form.get("action") === "create" ? null : await readRequest(auth.client, target);
    const command = readSourcingCommand(form, request?.quote_currency);
    if (command.action === "create" && command.training && !assistantTrainingFixturesEnabled()) {
      return { error: "Synthetic requests are disabled." };
    }
    if (command.action !== "create" && (!request || (!supplierAction && request.owner_id !== user.id))) {
      return { error: "This request is unavailable for your account." };
    }
    requestId = await executeSourcingCommand(auth.client, auth.supabaseOrigin, command, request);
  } catch (error) { return { error: error instanceof Error ? error.message : "This action could not be saved." }; }
  revalidatePath("/account/sourcing");
  redirect("/account/sourcing?request=" + encodeURIComponent(requestId));
}
