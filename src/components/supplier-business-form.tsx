"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { initialFormState } from "../auth/input";
import { saveBusinessProfile } from "../app/account/supplier/actions";
import { deviceCategories, partCategories } from "../supplier/business-profile";
import type { Database } from "../database/database.generated";

type Profile = Pick<Database["public"]["Tables"]["supplier_business_profiles"]["Row"],
  "business_name" | "business_email" | "business_phone" | "country_code" | "locality" | "service_areas" | "device_categories" | "part_categories">;
const textFields = [
  { name: "business_name", label: "Business name", autoComplete: "organization", maxLength: 160, required: true },
  { name: "business_email", label: "Business email", type: "email", autoComplete: "email", maxLength: 254, required: false },
  { name: "business_phone", label: "Business phone", type: "tel", autoComplete: "tel", maxLength: 32, required: false },
  { name: "country_code", label: "Country code", autoComplete: "country", maxLength: 2, required: true },
  { name: "locality", label: "Town or city", autoComplete: "address-level2", maxLength: 120, required: true },
  { name: "service_areas", label: "Service areas", maxLength: 1000, required: true },
] as const;
const categoryFields = [
  { name: "device_categories", label: "Supported devices", options: deviceCategories },
  { name: "part_categories", label: "Spare-parts categories", options: partCategories },
] as const;

export function SupplierBusinessForm({ owner, profile }: { owner: string; profile: Profile | null }) {
  const [state, action, working] = useActionState(saveBusinessProfile, initialFormState);
  const [text, setText] = useState<Record<string, string>>({
    business_name: profile?.business_name ?? "", business_email: profile?.business_email ?? "",
    business_phone: profile?.business_phone ?? "", country_code: profile?.country_code ?? "",
    locality: profile?.locality ?? "", service_areas: profile?.service_areas.join(", ") ?? "",
  });
  const [categories, setCategories] = useState({
    device_categories: profile?.device_categories ?? [], part_categories: profile?.part_categories ?? [],
  });
  const error = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state.error) error.current?.focus(); }, [state]);

  return <form action={action} className="auth-form" aria-busy={working}>
    {state.error && <div id="supplier-form-error" role="alert" tabIndex={-1} ref={error} className="auth-message auth-error">{state.error}</div>}
    <input type="hidden" name="owner" value={owner} />
    <p className="hint" id="supplier-contact-hint">Provide at least one business contact method.</p>
    <div className="supplier-business-fields">
      {textFields.map(field => {
        const hint = field.name === "service_areas" ? "supplier-areas-hint"
          : field.name === "business_email" || field.name === "business_phone" ? "supplier-contact-hint" : undefined;
        return <label key={field.name}>{field.label}
          <input name={field.name} type={"type" in field ? field.type : "text"}
            maxLength={field.maxLength} required={field.required} autoComplete={"autoComplete" in field ? field.autoComplete : undefined}
            placeholder={field.name === "country_code" ? "UG" : undefined}
            aria-invalid={state.field === field.name || undefined}
            aria-describedby={[hint, state.field === field.name && "supplier-form-error"].filter(Boolean).join(" ") || undefined}
            value={text[field.name]} onChange={event => setText(value => ({ ...value, [field.name]: event.target.value }))} />
        </label>;
      })}
    </div>
    <p className="hint" id="supplier-areas-hint">Separate up to eight districts, towns or delivery areas with commas.</p>
    {categoryFields.map(field => <fieldset key={field.name} className="supplier-categories"
      aria-describedby={state.field === field.name ? "supplier-form-error" : undefined}>
      <legend>{field.label}</legend>
      <div>{Object.entries(field.options).map(([code, label]) => <label key={code}>
        <input type="checkbox" name={field.name} value={code} checked={categories[field.name].includes(code)}
          onChange={event => {
            const checked = event.target.checked;
            setCategories(current => ({ ...current, [field.name]: checked
              ? [...current[field.name], code] : current[field.name].filter(value => value !== code) }));
          }} />
        {label}
      </label>)}</div>
    </fieldset>)}
    <button type="submit" className="button primary" disabled={working}>{working ? "Saving business profile…" : "Save business profile"}</button>
  </form>;
}
