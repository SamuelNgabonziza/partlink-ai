"use server";

import { evaluationNotice, frontierEvaluation } from "../../../auth/frontier-evaluation";
import { redirect } from "next/navigation";
import { requireAccount } from "../../../auth/server";
import { uuid } from "../../../sync/contracts";
import { orderActions, orderPath } from "../../../workflow/market-order";

export async function saveOrder(_state: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (frontierEvaluation()) return { error: evaluationNotice };
  const { auth, user } = await requireAccount();
  const id = form.get("id");
  const operation = form.get("operation");
  const action = form.get("action");
  const version = form.get("version");
  const input = form.get("note");
  const note = typeof input === "string" ? input.trim().replace(/\r?\n/g, " ") : "";
  if (form.get("actor") !== user.id || form.get("confirmed") !== "yes" || !uuid(id) || !uuid(operation) ||
    typeof action !== "string" || (action !== "place" && !Object.hasOwn(orderActions, action)) ||
    typeof version !== "string" || !/^[1-9]\d{0,2}$/.test(version) || Number(version) > 250 || note.length > 300) {
    return { error: "Review the order details and confirm this action." };
  }
  const result = action === "place"
    ? await auth.client.rpc("place_market_order", { p_request: id, p_quote_version: Number(version), p_operation: operation, p_confirm: true })
    : await auth.client.rpc("advance_market_order", { p_order: id, p_version: Number(version), p_operation: operation,
      p_action: action, p_confirm: true, ...(note ? { p_note: note } : {}) });
  if (result.error?.code === "42501") return { error: "This action is unavailable to your account." };
  if (result.error?.code === "23514") return { error: result.error.message === "There are not enough available units to reserve"
    ? result.error.message + "." : "The order or quote has changed, expired, or is no longer eligible. Refresh to review its status." };
  if (result.error || !result.data) return { error: "The order could not be saved. Refresh to check whether it went through." };
  redirect(orderPath + "?order=" + result.data);
}
