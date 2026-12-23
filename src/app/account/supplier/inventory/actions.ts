"use server";

import { redirect } from "next/navigation";
import { formText, type FormState } from "../../../../auth/input";
import { founderPreview } from "../../../../auth/founder-preview.mjs";
import { cleanText, readPart } from "../../../../catalogue/import-contract";
import { photoBucket, photosEnabled } from "../../../../database/marketplace-photos";
import { optimizeMarketplacePhoto } from "../../../../supplier/photo";
import { uuid } from "../../../../sync/contracts";
import { requireAccount } from "../../../../auth/server";
import { conditions, readInventoryForm } from "../../../../supplier/inventory";
import { isCurrency, parseMoney } from "../../../../workflow/quotation";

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


export async function manageMarketplacePhoto(_state: FormState, form: FormData): Promise<FormState> {
  if (!photosEnabled() || founderPreview(process.env)) return { error: "Photo publication is unavailable in this environment." };
  const { auth, user } = await requireAccount();
  if (formText(form, "owner") !== user.id) return { error: "Your account changed. Reopen the inventory page." };
  const listing = formText(form, "listing");
  const inventory = formText(form, "inventory");
  if (!uuid(listing) || !uuid(inventory)) return { error: "Select a published listing." };
  const remove = formText(form, "photoAction") === "remove";
  const { data: path, error } = await auth.client.rpc("marketplace_photo_path", { p_listing: listing, p_owned: true });
  if (!path || error) return { error: "Your listing must still be published and eligible for photo changes." };
  if (remove) {
    if (form.get("photoConsent") !== "yes") return { error: "Confirm the photo change first." };
    const result = await auth.client.storage.from(photoBucket).remove([path]);
    if (result.error) return { error: "The photograph could not be removed. Try again." };
  } else {
    if (form.get("photoConsent") !== "yes") return { error: "Confirm that you have permission to publish the photograph." };
    const file = form.get("photo");
    if (!(file instanceof File)) return { error: "Choose a product photograph." };
    let bytes;
    try { bytes = await optimizeMarketplacePhoto(file); }
    catch (issue) { return { error: issue instanceof Error ? issue.message : "The photo was rejected." }; }
    const result = await auth.client.storage.from(photoBucket).upload(path, bytes, { contentType: "image/webp", upsert: true });
    if (result.error) return { error: "The photograph could not be saved. Check the listing and try again." };
  }
  redirect("/account/supplier/inventory?photo=" + (remove ? "removed" : "saved") + "&edit=" + encodeURIComponent(inventory));
}

export async function publishQuickProduct(_state: FormState, form: FormData): Promise<FormState> {
  const { auth, user } = await requireAccount();
  if (formText(form, "owner") !== user.id) return { error: "Your account changed. Reopen the inventory page." };

  const name = cleanText(formText(form, "marketplaceName"), 120);
  if (!name || /[@\u0000-\u001f\u007f]|https?:\/\/|www\./i.test(name)) {
    return { error: "Enter a valid product name (no links or email addresses)." };
  }
  const currency = formText(form, "currency");
  const price = isCurrency(currency) ? parseMoney(formText(form, "price"), currency) : null;
  if (price === null || price < 1 || price > 900000000000) {
    return { error: "Enter a positive selling price in UGX, KES or USD." };
  }
  const quantityRaw = formText(form, "quantity").trim();
  if (!/^[1-9]\d{0,5}$/.test(quantityRaw)) {
    return { error: "Enter a stock quantity of at least 1." };
  }
  const condition = formText(form, "condition");
  if (!Object.hasOwn(conditions, condition)) return { error: "Choose a valid condition." };

  const discountRaw = cleanText(formText(form, "discount"), 60);
  let part;
  try {
    part = readPart({
      manufacturer: formText(form, "manufacturer"),
      model: formText(form, "model") || name,
      partNumber: formText(form, "partNumber") || name.slice(0, 40),
      category: formText(form, "category") || "Equipment",
    });
  } catch (issue) {
    return { error: issue instanceof Error ? issue.message : "Check the product details." };
  }

  const attributes: Record<string, string> = {};
  if (discountRaw) attributes.discount = discountRaw.toLowerCase();

  let catalogueId = "";
  try {
    const { data: inserted, error: insertError } = await auth.client.from("catalogue_imports").insert({
      manufacturer: part.manufacturer,
      model: part.model,
      part_number: part.partNumber,
      category: part.category,
      attributes,
      price: formText(form, "price").trim(),
      currency,
      availability: "in-stock",
      source_reference: "Supplier upload",
      source_label: "Supplier upload",
      rights: "original",
      original_row: { line: 1, headings: ["name"], cells: [name] },
    }, { defaultToNull: false }).select("id").single();
    if (insertError?.code === "23505") return { error: "This product/part number already exists in your inventory. Edit it below instead." };
    if (insertError || !inserted?.id) return { error: "Could not save product record. Try again." };
    catalogueId = inserted.id;

    const { error: publishError } = await auth.client.rpc("save_supplier_marketplace_inventory", {
      p_id: catalogueId,
      p_revision: 0,
      p_quantity: Number(quantityRaw),
      p_availability: "in-stock",
      p_condition: condition,
      p_currency: currency,
      p_price_minor: price,
      p_reviewed: true,
      p_publish: true,
      p_publish_authorized: true,
      p_part: {
        manufacturer: part.manufacturer,
        model: part.model,
        partNumber: part.partNumber,
        category: part.category,
        attributes,
      },
      p_name: name,
      p_publish_details: true,
      p_supplier_declares_fit: false,
    });
    if (publishError?.code === "42501") {
      return { error: "Your supplier account is not verified yet. Once verified in Supabase, you can publish directly." };
    }
    if (publishError) return { error: "Product saved privately, but could not publish to marketplace yet." };

    const file = form.get("photo");
    if (file instanceof File && file.size > 0 && photosEnabled() && !founderPreview(process.env)) {
      const stored = await auth.client.from("supplier_inventory").select("listing_id").eq("catalogue_id", catalogueId).maybeSingle();
      if (stored.data?.listing_id) {
        const { data: path } = await auth.client.rpc("marketplace_photo_path", { p_listing: stored.data.listing_id, p_owned: true });
        if (path) {
          const bytes = await optimizeMarketplacePhoto(file);
          await auth.client.storage.from(photoBucket).upload(path, bytes, { contentType: "image/webp", upsert: true });
        }
      }
    }
  } catch (issue) {
    return { error: issue instanceof Error ? issue.message : "Could not publish product. Try again." };
  }
  redirect("/account/supplier/inventory?published=1");
}
