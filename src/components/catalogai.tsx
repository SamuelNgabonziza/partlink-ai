"use client";

import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Database, Search } from "lucide-react";
import { importFields, maxImportText, partKey, readPart, rights, rightsLabels, rowRelationship } from "../catalogue/import-contract";
import type { DraftImport, ImportField, ImportRights, PrivatePart } from "../catalogue/import-contract";
import { localImportIntelligence, mappedRows, parseImport } from "../catalogue/import-intelligence";
import { readPrivateCatalogue, type PrivatePartSummary } from "../catalogue/private-reader";
import { Empty, Feedback, Panel, errorMessage } from "./ui";
import { PrivatePartMatches } from "./private-part-matches";

type Grid = ReturnType<typeof parseImport>;
type Mapping = Parameters<typeof mappedRows>[1];
const labels: Record<ImportField, string> = {
  manufacturer: "Manufacturer", model: "Device model", partNumber: "Part number", category: "Category",
  configuration: "Configuration", connector: "Connector", layout: "Layout", price: "Price", currency: "Currency",
  availability: "Availability", sourceReference: "Source reference",
};
const sample = "Brand,Device,MPN,Component Type,Connector,Price,Currency,Stock,Reference\n" +
  "Arcfield,Arcfield A14,AX-T14-201,Trackpad,wide,85000,UGX,Available,Demo row 1\n" +
  "Arcfield,Arcfield A14,AX-T14-299,Touchpad,wide,73000,UGX,Backorder,Demo row 2\n" +
  "Wattle Works,Cloudleaf 15,WW-TP-15,Touchpad,slim,62000,UGX,In stock,Invented vendor list row 3";

export function CatalogAI({ owner }: { owner: string }) {
  const [input, setInput] = useState("");
  const [header, setHeader] = useState(true);
  const [delimiter, setDelimiter] = useState("auto");
  const [grid, setGrid] = useState<Grid | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [uncertain, setUncertain] = useState<ImportField[]>([]);
  const [drafts, setDrafts] = useState<DraftImport[]>([]);
  const [confirmed, setConfirmed] = useState<number[]>([]);
  const [source, setSource] = useState("");
  const [permission, setPermission] = useState<ImportRights | "">("");
  const [authorized, setAuthorized] = useState(false);
  const [records, setRecords] = useState<PrivatePartSummary[]>([]);
  const [limited, setLimited] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void readPrivateCatalogue(owner, controller.signal).then(({ items, limited }) => {
      setRecords(items); setLimited(limited);
    }).catch(issue => {
      if (!controller.signal.aborted) setLoadError(errorMessage(issue));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [owner]);

  const review = useMemo(() => drafts.map(draft => {
    try { return { part: readPart(draft.values), error: "" }; }
    catch (issue) { return { part: null, error: errorMessage(issue) }; }
  }), [drafts]);
  const savedKeys = useMemo(() => new Map(records.map(item => [partKey(item), item])), [records]);
  const confirmedKeys = confirmed.flatMap(index => review[index]?.part ? [partKey(review[index].part)] : []);
  const ambiguousSelection = new Set(confirmedKeys).size !== confirmedKeys.length;
  const matches = search.trim() ? localImportIntelligence.search(records, search).map(({ part, reason }) => ({ ...part, reason })) : records.slice(0, 20);

  function resetInput() {
    setGrid(null); setDrafts([]); setConfirmed([]); setNotice(""); setError("");
    setAuthorized(false);
  }

  function extract(text = input, useHeader = header, separator = delimiter) {
    resetInput();
    try {
      const parsed = parseImport(text, useHeader, separator);
      const proposal = localImportIntelligence.propose(parsed);
      setGrid(parsed);
      setMapping(proposal.mapping);
      setUncertain(proposal.uncertain);
      setDrafts(mappedRows(parsed, proposal.mapping));
    } catch (issue) { setError(errorMessage(issue)); }
  }

  function remap(field: ImportField, column: string) {
    if (!grid) return;
    const next = { ...mapping };
    if (!column) delete next[field];
    else next[field] = Number(column);
    setMapping(next);
    setUncertain(previous => previous.filter(item => item !== field));
    setDrafts(mappedRows(grid, next));
    setConfirmed([]);
    setNotice("");
  }

  function related(part: PrivatePart, index: number) {
    const key = partKey(part);
    const existing = savedKeys.get(key);
    if (existing) return rowRelationship(part, existing) === "duplicate"
      ? "Duplicate of a saved record. Keep the original." : "Conflicts with a saved record. This import cannot replace it.";
    const peers = review.filter((item, i) => i !== index && item.part && partKey(item.part) === key);
    if (peers.some(item => item.part && rowRelationship(part, item.part) === "conflict")) {
      return "Conflicting entries in this batch. Verify the source and confirm only one.";
    }
    return peers.length ? "Duplicate in this batch. Confirm only one." : "";
  }

  async function save() {
    setNotice(""); setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/account/catalogue", {
        method: "POST", headers: { "Content-Type": "application/json", "X-PartLink-Account": owner },
        body: JSON.stringify({ source, rights: permission, authorized, rows: confirmed.map(index => drafts[index]) }),
      });
      const body = await response.json() as { count?: number; error?: string };
      if (!response.ok) throw new Error(body.error ?? "The reviewed import could not be saved.");
      resetInput(); setInput(""); setAuthorized(false);
      setNotice(body.count + " reviewed records saved to your private catalogue.");
      try {
        const fresh = await readPrivateCatalogue(owner);
        setRecords(fresh.items); setLimited(fresh.limited); setLoadError("");
      } catch (issue) { setLoadError(errorMessage(issue)); }
    } catch (issue) { setError(errorMessage(issue)); }
    finally { setSaving(false); }
  }

  return <div className="stack catalogai">
    <header className="catalogue-title"><Database aria-hidden size={26} /><div>
      <h1>CatalogAI</h1>
      <p>Turn authorized component lists into a private catalogue you can search with PartVision.</p>
    </div></header>
    {loadError && <Feedback error>{loadError}</Feedback>}
    <Panel title="1. Add your component list" icon={ClipboardList} description="Upload CSV or paste a list with comma, tab, semicolon or pipe separators. Use up to 50 rows.">
      <form className="stack" onSubmit={event => { event.preventDefault(); extract(); }}>
        <label>CSV file<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" disabled={saving} onChange={async event => {
          const file = event.currentTarget.files?.[0];
          if (!file) return;
          resetInput();
          try {
            if (file.size > maxImportText * 4) throw new Error("This file is too large.");
            const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
            if (text.length > maxImportText) throw new Error("This file exceeds 60,000 characters.");
            setInput(text);
          } catch (issue) { setError(errorMessage(issue)); }
        }} /></label>
        <label>Component list<textarea rows={5} value={input} maxLength={maxImportText} disabled={saving}
          placeholder="Brand,Model,Part number,Category" onChange={event => { setInput(event.target.value); resetInput(); }} /></label>
        <div className="actions catalogue-options">
          <label className="check"><input type="checkbox" checked={header} onChange={event => {
            setHeader(event.target.checked); resetInput();
          }} />First row contains headings</label>
          <label>Column separator<select value={delimiter} onChange={event => { setDelimiter(event.target.value); resetInput(); }}>
            <option value="auto">Detect automatically</option><option value=",">Comma</option><option value={"\t"}>Tab</option>
            <option value=";">Semicolon</option><option value="|">Pipe</option>
          </select></label>
        </div>
        <div className="actions"><button className="button primary" disabled={saving || !input.trim()}>Preview extraction</button>
          <button className="button secondary" type="button" onClick={() => {
            setInput(sample); setHeader(true); setDelimiter(","); setSource("PartLink synthetic sample"); setPermission("synthetic");
            setAuthorized(false); extract(sample, true, ",");
          }}>Try a synthetic list</button></div>
      </form>
    </Panel>
    {grid && <Panel title="2. Review columns and records" description="Suggestions come from column names and examples in the list. Changing a mapping resets row confirmations.">
      <details className="disclosure" open><summary>Field mapping</summary>
        <div className="catalogue-mapping">{importFields.map(field => <label key={field}>{labels[field]}
          <select value={mapping[field] ?? ""} onChange={event => remap(field, event.target.value)}>
            <option value="">Unmapped</option>
            {grid.headings.map((heading, i) => <option key={i} value={i}
              disabled={importFields.some(other => other !== field && mapping[other] === i)}>
              {heading || "Column " + (i + 1)}
            </option>)}
          </select>
          {uncertain.includes(field) && <small className="catalogue-warning">Check this mapping</small>}
        </label>)}</div>
      </details>
      <div className="catalogue-review stack">
        {drafts.map((draft, index) => {
          const result = review[index]!;
          const conflict = result.part ? related(result.part, index) : "";
          const stored = result.part && savedKeys.has(partKey(result.part));
          return <section key={draft.original.line} className="catalogue-row stack">
            <div><strong>{result.part?.partNumber || draft.values.partNumber || "Line " + draft.original.line}</strong>
              <p>{result.part ? result.part.model + " · " + result.part.category : "Review the extracted fields"}</p></div>
            {result.part && <p className="hint">
              {result.part.price ? result.part.currency + " " + result.part.price : "Price missing"} ·{" "}
              {result.part.availability ?? "Availability missing"} ·{" "}
              {Object.keys(result.part.attributes).length ? "Configuration provided by source" : "Configuration missing"}
            </p>}
            {result.error && <p className="catalogue-warning">{result.error}</p>}
            {conflict && <p className="catalogue-warning">{conflict}</p>}
            <details className="disclosure"><summary>Edit fields or view original row {draft.original.line}</summary>
              <div className="catalogue-mapping">{importFields.map(field => <label key={field}>{labels[field]}
                <input value={draft.values[field]} maxLength={field === "configuration" ? 640 : 160}
                  onChange={event => {
                    const value = event.target.value;
                    setDrafts(previous => previous.map((row, i) => i === index ? { ...row, values: { ...row.values, [field]: value } } : row));
                    setConfirmed(previous => previous.filter(i => i !== index));
                  }} />
              </label>)}</div>
              <dl className="catalogue-original">{draft.original.headings.map((heading, i) => <div key={i}>
                <dt>{heading || "Column " + (i + 1)}</dt><dd>{draft.original.cells[i] || "—"}</dd>
              </div>)}</dl>
            </details>
            <label className="check"><input type="checkbox" checked={confirmed.includes(index)}
              disabled={Boolean(result.error || stored || saving)} onChange={event => {
                const checked = event.target.checked;
                setConfirmed(previous => checked ? [...previous, index] : previous.filter(i => i !== index));
              }} />Confirm reviewed row {draft.original.line}</label>
          </section>;
        })}
      </div>
    </Panel>}
    {grid && <Panel title="3. Confirm the source and save privately" description="Imported records remain visible to you. Catalogue review cannot grant publication rights or validate fit.">
      <form className="stack" onSubmit={event => { event.preventDefault(); void save(); }}>
        <label>Source name or document reference<input value={source} required maxLength={160} onChange={event => setSource(event.target.value)} /></label>
        <label>Data use permission<select required value={permission} onChange={event => {
          setPermission(event.target.value as ImportRights | ""); setAuthorized(false);
        }}><option value="">Select permission</option>{rights.map(item => <option key={item} value={item}>{rightsLabels[item]}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={authorized} onChange={event => setAuthorized(event.target.checked)} />
          I have permission to store and use these records privately.</label>
        {ambiguousSelection && <p className="catalogue-warning" role="status">Select only one record per manufacturer, model and part number.</p>}
        <button className="button primary" disabled={saving || loading || !authorized || !permission || !confirmed.length || ambiguousSelection}>
          {saving ? "Saving…" : "Save " + confirmed.length + " reviewed records"}
        </button>
      </form>
    </Panel>}
    {error && <Feedback error>{error}</Feedback>}
    {notice && <Feedback>{notice}</Feedback>}
    <Panel title="Search your private catalogue" icon={Search} description="Identifier matches appear first. Similar text is a candidate for you to verify.">
      <label>Search reviewed records<input type="search" value={search} maxLength={320} onChange={event => setSearch(event.target.value)} /></label>
      {limited && <p className="hint">This view searches the first 2,000 reviewed records.</p>}
      {loading ? <p role="status">Loading your records…</p> : matches.length ?
        <PrivatePartMatches parts={matches} /> : <Empty>{search ? "No matching reviewed records." : "There are no reviewed records to display."}</Empty>}
    </Panel>
  </div>;
}
