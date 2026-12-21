"use server";

import { evaluationNotice, frontierEvaluation } from "../../../auth/frontier-evaluation";
import { redirect } from "next/navigation";
import { requireAccount } from "../../../auth/server";
import { changeCommercialQuote, readCommercialQuotes } from "../../../database/commercial-quotations";
import { uuid } from "../../../sync/contracts";
import { quotationPath, readCommercialCommand } from "../../../workflow/commercial-quotation";

export async function saveCommercialQuote(_previous: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (frontierEvaluation() && form.get("action") !== "draft") return { error: evaluationNotice };
  const { auth, user } = await requireAccount();
  if (form.get("actor") !== user.id) return { error: "Your signed-in account changed. Reopen the quotation." };
  let id: string;
  try {
    const operation = form.get("action");
    const target = form.get("requestId");
    if (!uuid(target)) return { error: "Open a valid quotation request." };
    const rows = operation === "quote" || operation === "counter" ? await readCommercialQuotes(auth.client, target) : [];
    const command = readCommercialCommand(form, rows[0]?.currency);
    id = await changeCommercialQuote(auth.client, command);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The quotation could not be saved." };
  }
  redirect(quotationPath + "?request=" + id);
}
