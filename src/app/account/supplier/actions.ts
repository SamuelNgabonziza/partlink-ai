"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formText, type FormState } from "../../../auth/input";
import { requireAccount } from "../../../auth/server";
import { parseBusinessProfile } from "../../../supplier/business-profile";

export async function saveBusinessProfile(_state: FormState, form: FormData): Promise<FormState> {
  const { auth, user } = await requireAccount();
  if (formText(form, "owner") !== user.id) {
    return { error: "Your signed-in account changed. Reopen the supplier profile before saving." };
  }
  const parsed = parseBusinessProfile(form);
  if (!parsed.data) return { error: parsed.error, field: parsed.field };

  try {
    // Postgres supplies the owner from the verified session. Verification fields are not writable here.
    const { error } = await auth.client.from("supplier_business_profiles").upsert(parsed.data, { onConflict: "user_id" });
    if (error) return { error: "Your business profile could not be saved. Try again." };
  } catch {
    return { error: "Your business profile could not be saved. Try again." };
  }
  revalidatePath("/account/supplier");
  redirect("/account/supplier?state=saved");
}
