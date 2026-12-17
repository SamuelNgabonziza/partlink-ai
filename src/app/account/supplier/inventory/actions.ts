"use server";

import { redirect } from "next/navigation";
import { formText, type FormState } from "../../../../auth/input";
import { requireAccount } from "../../../../auth/server";
import { readInventoryForm } from "../../../../supplier/inventory";

export async function saveInventory(_state: FormState, form: FormData): Promise<FormState> {
  const { auth, user } = await requireAccount();
  if (formText(form, "owner") !== user.id) return { error: "Your account changed. Reopen the inventory page." };
  let input: ReturnType<typeof readInventoryForm>;
  try { input = readInventoryForm(form); }
  catch (error) { return { error: error instanceof Error ? error.message : "Review the inventory details." }; }

  const name = formText(form, "marketplaceName").trim();
  const details = form.get("marketplacePermission") === "yes";
  if (input.p_publish && (!details || !name || name.length > 120 || /[@\u0000-\u001f\u007f]|https?:\/\/|www\./i.test(name))) {
    return { error: "Enter a public component name and confirm permission to publish the marketplace details." };
  }
  try {
    const { error } = await auth.client.rpc("save_supplier_marketplace_inventory", { ...input,
      p_name: name, p_publish_details: details, p_supplier_declares_fit: form.get("declaresFit") === "yes",
    });
    if (error?.code === "40001") return { error: "This record was updated elsewhere. Reload it before saving again." };
    if (error?.code === "23505") return { error: "That identity already exists in your catalogue. Open the existing record to review it." };
    if (error?.code === "42501") return { error: "This action is unavailable. Check ownership, your supplier role and publication eligibility." };
    if (error) return { error: "The record could not be saved. Review the inventory details and try again." };
  } catch {
    return { error: "Inventory storage is unavailable. Try again later." };
  }
  redirect("/account/supplier/inventory?saved=1&edit=" + encodeURIComponent(input.p_id));
}
