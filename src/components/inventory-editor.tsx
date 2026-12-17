"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { saveInventory } from "../app/account/supplier/inventory/actions";
import { initialFormState } from "../auth/input";
import type { InventoryRow } from "../database/supplier-inventory";
import { availabilityLabels, conditions } from "../supplier/inventory";
import { marketplaceSpecLabels } from "../supplier/marketplace";
import { currencies, isCurrency } from "../workflow/quotation";
import { currencyAmount } from "../workflow/reverse-sourcing";

export function InventoryEditor({ item, owner, mayPublish, marketplaceName, declaresFit }: {
  item: InventoryRow; owner: string; mayPublish: boolean; marketplaceName: string; declaresFit: boolean;
}) {
  const [state, action, busy] = useActionState(saveInventory, initialFormState);
  const error = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state.error) error.current?.focus(); }, [state]);
  const [values, setValues] = useState({
    manufacturer: item.manufacturer, model: item.model, partNumber: item.part_number, category: item.category,
    attributes: Object.entries(item.attributes ?? {}).map(([name, value]) => name + "=" + value).join("\n"),
    quantity: String(item.quantity ?? 0), condition: item.condition ?? "new",
    availability: item.availability ?? "out-of-stock", currency: item.currency ?? "UGX",
    price: item.price_minor !== null && isCurrency(item.currency) ? currencyAmount(item.price_minor, item.currency) : "",
    visibility: mayPublish && item.published ? "public" : "private",
  });
  const [reviewed, setReviewed] = useState(false);
  const [permission, setPermission] = useState(false);
  const [details, setDetails] = useState(false);
  const [publicName, setPublicName] = useState(marketplaceName);
  const [fit, setFit] = useState(declaresFit);
  const textFields = [
    ["manufacturer", "Manufacturer"], ["model", "Device model"], ["partNumber", "Part number"], ["category", "Part category"],
  ] as const;
  const selects = [
    ["condition", "Condition", conditions], ["availability", "Availability", availabilityLabels],
    ["currency", "Currency", Object.fromEntries(Object.keys(currencies).map(code => [code, code]))],
  ] as const;
  return <form action={action} className="auth-form" aria-busy={busy}>
    <input type="hidden" name="owner" value={owner} />
    <input type="hidden" name="id" value={item.id} />
    <input type="hidden" name="revision" value={item.revision} />
    {state.error && <div className="auth-message auth-error" role="alert" tabIndex={-1} ref={error}>{state.error}</div>}
    <div className="inventory-fields">
      {textFields.map(([name, label]) => <label key={name}>{label}
        <input name={name} maxLength={160} required value={values[name]}
          onChange={e => setValues(previous => ({ ...previous, [name]: e.target.value }))} />
      </label>)}
      <label>Stock quantity<input name="quantity" type="number" min={0} max={1000000} required value={values.quantity}
        onChange={e => setValues(previous => ({ ...previous, quantity: e.target.value }))} /></label>
      <label>Selling price<input name="price" inputMode="decimal" maxLength={18} required value={values.price}
        onChange={e => setValues(previous => ({ ...previous, price: e.target.value }))} /></label>
      {selects.map(([name, label, options]) => <label key={name}>{label}
        <select name={name} value={values[name]} onChange={e => setValues(previous => ({ ...previous, [name]: e.target.value }))}>
          {Object.entries(options).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
        </select>
      </label>)}
      <label>Visibility<select name="visibility" value={values.visibility}
        onChange={e => setValues(previous => ({ ...previous, visibility: e.target.value }))}>
        <option value="private">Private</option>
        {mayPublish && <option value="public">Publish offer</option>}
      </select></label>
    </div>
    <label>Technical specifications<textarea name="attributes" rows={3} maxLength={1600} value={values.attributes}
      aria-describedby="inventory-spec-help" onChange={e => setValues(previous => ({ ...previous, attributes: e.target.value }))} /></label>
    <p className="hint" id="inventory-spec-help">Enter one name=value per line. These supplier declarations are separate from reviewed compatibility evidence.</p>
    <label className="inventory-check"><input type="checkbox" name="reviewed" value="yes" required checked={reviewed}
      onChange={e => setReviewed(e.target.checked)} /> I reviewed the part identity and specifications.</label>
    {values.visibility === "public" && <label className="inventory-check"><input type="checkbox" name="publicationPermission" value="yes"
      required checked={permission} onChange={e => setPermission(e.target.checked)} />
      I am allowed to publish these supplier-created product identifiers and offer details.</label>}
    {values.visibility === "public" && <fieldset className="inventory-add-fields">
      <legend>Public marketplace details</legend>
      <label>Public component name<input name="marketplaceName" value={publicName} onChange={e => setPublicName(e.target.value)}
        required maxLength={120} /></label>
      <p className="hint">The marketplace shows your verified business name, town and country code. It can show these specification fields if you provide them: {Object.values(marketplaceSpecLabels).join(", ")}. Keep contact details, private references and internal costs out of all public fields.</p>
      <label className="inventory-check"><input name="declaresFit" type="checkbox" value="yes" checked={fit}
        onChange={e => setFit(e.target.checked)} /> I declare that this part fits the listed device. This is a supplier claim.</label>
      <label className="inventory-check"><input name="marketplacePermission" type="checkbox" value="yes" required checked={details}
        onChange={e => setDetails(e.target.checked)} /> I approve publishing the business location, business name, component name and listed specifications.</label>
    </fieldset>}
    {!mayPublish && <p className="hint">Publication requires a verified supplier business, an active supplier role and a record you created.</p>}
    <button className="button primary" disabled={busy} type="submit">{busy ? "Saving inventory…" : "Save inventory"}</button>
  </form>;
}
