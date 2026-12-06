"use client";

import { useState } from "react";

type Choice = { id: string; label: string; fields: { field: string; value: string }[] };

export function SourcingPartChoice({ choices, initial }: { choices: Choice[]; initial: string }) {
  const [partId, select] = useState(initial);
  const fields = choices.find(item => item.id === partId)?.fields ?? [];
  return <>
    <label>Catalogue part<select name="catalogueId" required value={partId} onChange={event => select(event.target.value)}>
      <option value="">Select a reviewed part</option>
      {choices.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select></label>
    {fields.length > 0 && <fieldset key={partId} className="stack">
      <legend>Optional specifications to share</legend>
      {fields.map(({ field, value }) => <label className="check" key={field}>
        <input type="checkbox" name="sharedField" value={field} />Share {field.replaceAll("-", " ")} · {value}
      </label>)}
    </fieldset>}
  </>;
}
