"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { rightsLabels, rights, readImport } from "../catalogue/import-contract";
import { Feedback } from "./ui";

const fields = [
  ["manufacturer", "Manufacturer"], ["model", "Device model"], ["partNumber", "Part number"], ["category", "Part category"],
] as const;

export function InventoryPartForm({ owner }: { owner: string }) {
  const router = useRouter();
  const [failure, setFailure] = useState("");
  const [working, setWorking] = useState(false);
  const busy = useRef(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = new FormData(event.currentTarget);
    const headings = [...fields.map(([name]) => name), "configuration"];
    const values = Object.fromEntries(headings.map(name => [name, String(form.get(name) ?? "")]));
    const request = {
      source: form.get("source"), rights: form.get("rights"), authorized: form.get("authorized") === "yes",
      rows: [{ values, original: { line: 1, headings, cells: headings.map(name => values[name]!) } }],
    };
    setFailure("");
    setWorking(true);
    busy.current = true;
    try {
      readImport(request);
      const response = await fetch("/api/account/catalogue", {
        method: "POST", headers: { "Content-Type": "application/json", "X-PartLink-Account": owner },
        body: JSON.stringify(request),
      });
      const reply = await response.json() as { error?: string };
      if (!response.ok) throw new Error(reply.error ?? "The part could not be saved.");
      router.replace("/account/supplier/inventory?added=1");
      router.refresh();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "The part could not be saved.");
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }
  return <form onSubmit={save} className="auth-form" aria-busy={working}>
    {failure && <Feedback error>{failure}</Feedback>}
    <fieldset disabled={working} className="inventory-add-fields">
      <legend>Reviewed part details</legend>
      <div className="inventory-fields">
        {fields.map(([name, label]) => <label key={name}>{label}<input name={name} maxLength={160} required /></label>)}
        <label>Source name or reference<input name="source" maxLength={160} required /></label>
        <label>Data use permission<select name="rights" required defaultValue="">
          <option value="">Select permission</option>
          {rights.map(value => <option key={value} value={value}>{rightsLabels[value]}</option>)}
        </select></label>
      </div>
      <label>Technical specifications (optional)<textarea name="configuration" maxLength={640} rows={2}
        placeholder="connector=wide; layout=us" aria-describedby="new-part-spec-help" /></label>
      <p id="new-part-spec-help" className="hint">Use name=value pairs separated by semicolons. Review the details before saving.</p>
      <label className="inventory-check"><input type="checkbox" name="authorized" value="yes" required />
        I reviewed this record and have permission to store and use it privately.</label>
      <button className="button primary" type="submit" disabled={working}>{working ? "Saving part…" : "Save reviewed part"}</button>
    </fieldset>
  </form>;
}
