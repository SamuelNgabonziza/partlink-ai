"use client";

import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Database, Search } from "lucide-react";
import { importFields, maxImportText, partKey, rights, rightsLabels, rowRelationship } from "../catalogue/import-contract";
import type { DraftImport, ImportField, ImportRights } from "../catalogue/import-contract";
import type { SupplierColumns } from "../catalogue/catalogsync-preview";
import { localImportIntelligence, mappedRows, parseImport } from "../catalogue/import-intelligence";
import { readPrivateCatalogue, type PrivatePartSummary } from "../catalogue/private-reader";
import { Empty, Feedback, Panel, errorMessage } from "./ui";
import { PrivatePartMatches } from "./private-part-matches";

type Grid = ReturnType<typeof parseImport>;
type Mapping = Parameters<typeof mappedRows>[1];
type PreviewEngine = typeof import("../catalogue/catalogsync-preview");
const labels: Record<ImportField, string> = {
  manufacturer: "Manufacturer", model: "Device model", partNumber: "Part number", category: "Category",
  configuration: "Configuration", connector: "Connector", layout: "Layout", price: "Price", currency: "Currency",
  availability: "Availability", sourceReference: "Source reference",
};
const sample = "Brand,Device,MPN,Component Type,Connector,Price,Currency,Stock,Reference\n" +
  "Arcfield,Arcfield A14,AX-T14-201,Trackpad,wide,85000,UGX,Available,Demo row 1\n" +
  "Arcfield,Arcfield A14,AX-T14-299,Touchpad,wide,73000,UGX,Backorder,Demo row 2\n" +
  "Wattle Works,Cloudleaf 15,WW-TP-15,Touchpad,slim,62000,UGX,In stock,Invented vendor list row 3";

export function CatalogAI({ owner, training }: { owner: string; training: boolean }) {
  const [input, setInput] = useState("");
  const [header, setHeader] = useState(true);
  const [delimiter, setDelimiter] = useState("auto");
  const [grid, setGrid] = useState<Grid | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [uncertain, setUncertain] = useState<ImportField[]>([]);
  const [drafts, setDrafts] = useState<DraftImport[]>([]);
  const [engine, setEngine] = useState<PreviewEngine>();
  const [supplierOverrides, setSupplierOverrides] = useState<Partial<Record<keyof SupplierColumns, number | null>>>({});
  const [previewError, setPreviewError] = useState("");
  const [openRows, setOpenRows] = useState<number[]>([]);
  const [confirmed, setConfirmed] = useState<number[]>([]);
  const [source, setSource] = useState("");
  const [permission, setPermission] = useState<ImportRights | "">("");
  const [authorized, setAuthorized] = useState(false);
  const [records, setRecords] = useState<PrivatePartSummary[]>([]);
  const [limited, setLimited] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [category, setCategory] = useState("");
  const [comparison, setComparison] = useState<string[]>([]);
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

  const supplierColumns = useMemo(() => {
    const suggested = engine && grid ? engine.suggestSupplierColumns(grid.headings) : {};
    const occupied = Object.values(mapping);
    const column = (field: keyof SupplierColumns) => {
      const selected = supplierOverrides[field] === undefined ? suggested[field] : supplierOverrides[field];
      return typeof selected === "number" && !occupied.includes(selected) ? selected : undefined;
    };
    return { name: column("name"), reference: column("reference") };
  }, [engine, grid, mapping, supplierOverrides]);
  const preview = useMemo(() => engine?.previewMappedCatalogue(drafts, supplierColumns), [engine, drafts, supplierColumns]);
  const savedKeys = useMemo(() => new Map(records.map(item => [partKey(item), item])), [records]);
  const confirmedKeys = confirmed.flatMap(index => {
    const part = preview?.rows[index]?.part;
    return part ? [partKey(part)] : [];
  });
  const ambiguousSelection = new Set(confirmedKeys).size !== confirmedKeys.length;
  const manufacturers = [...new Set(records.map(part => part.manufacturer))].sort();
  const categories = [...new Set(records.map(part => part.category))].sort();
  const filtered = records.filter(part => (!manufacturer || part.manufacturer === manufacturer) && (!category || part.category === category));
  const matches = search.trim() ? localImportIntelligence.search(filtered, search).map(({ part, reason }) => ({ ...part, reason })) : filtered.slice(0, 20);
  const compared = comparison.flatMap(id => records.find(part => part.id === id) ?? []);

  function resetInput() {
    setGrid(null); setDrafts([]); setConfirmed([]); setNotice(""); setError("");
    setAuthorized(false); setSupplierOverrides({}); setPreviewError(""); setOpenRows([]);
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
      if (!engine) void import("../catalogue/catalogsync-preview").then(setEngine, () => {
        setPreviewError("The local preview could not load. Try Preview extraction again.");
      });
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

  async function save() {
    if (!preview || !authorized || !permission || !confirmed.length || confirmedKeys.length !== confirmed.length ||
        ambiguousSelection || confirmedKeys.some(key => savedKeys.has(key))) return;
    setNotice(""); setError("");
    setSaving(true);
    try {
      const rows = confirmed.map(index => {
        const draft = drafts[index]!;
        const { supplierIssues } = preview.rows[index]!;
        if (!supplierIssues.length) return draft;
        return { ...draft, original: { ...draft.original, cells: draft.original.cells.map((cell, column) =>
          supplierIssues.some(issue => issue.column === column) ? "" : cell) } };
      });
      const response = await fetch("/api/account/catalogue", {
        method: "POST", headers: { "Content-Type": "application/json", "X-PartLink-Account": owner },
        body: JSON.stringify({ source, rights: permission, authorized, rows }),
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
          {training && <button className="button secondary" type="button" onClick={() => {
            setInput(sample); setHeader(true); setDelimiter(","); setSource("PartLink synthetic sample"); setPermission("synthetic");
            setAuthorized(false); extract(sample, true, ",");
          }}>Try a synthetic list</button>}</div>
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
      {preview && <details className="disclosure"><summary>Supplier offer columns</summary>
        <div className="catalogue-mapping">{([["name", "Supplier name"], ["reference", "Supplier record ID"]] as const).map(([field, label]) =>
          <label key={field}>{label}
            <select value={supplierColumns[field] ?? ""} disabled={saving} onChange={event => {
              const value = event.target.value;
              setSupplierOverrides(previous => ({ ...previous, [field]: value === "" ? null : Number(value) }));
              setConfirmed([]);
            }}>
              <option value="">Unmapped</option>
              {grid.headings.map((heading, i) => <option key={i} value={i} disabled={Object.values(mapping).includes(i) ||
                supplierColumns[field === "name" ? "reference" : "name"] === i}>{heading || "Column " + (i + 1)}</option>)}
            </select>
          </label>)}</div>
      </details>}
      {previewError ? <Feedback error>{previewError}</Feedback> : !preview && <p role="status">Loading the local preview…</p>}
      <div className="catalogue-review stack">
        {preview?.rows.map((result, index) => {
          const draft = drafts[index]!;
          const details = preview.diagnostics.get(result.row_id);
          const stored = result.part ? savedKeys.get(partKey(result.part)) : undefined;
          return <section key={result.row_id} className="catalogue-row stack">
            <div><strong>{result.part?.partNumber || draft.values.partNumber || "Line " + draft.original.line}</strong>
              <p>{result.part ? result.part.model + " · " + result.part.category : "Review the extracted fields"}</p></div>
            {(result.supplier || result.reference) && <p className="hint">Supplier offer {[result.supplier, result.reference].filter(Boolean).join(" · ")}</p>}
            {result.supplierIssues.map(({ field, limit }) => <p key={field} className="catalogue-warning">
              {field === "name" ? "Supplier name" : "Supplier record ID"} needs valid text of up to {limit} characters. This value will be omitted if you save the row.
            </p>)}
            {result.part && <p className="hint">
              {result.part.price ? result.part.currency + " " + result.part.price : "Price missing"} ·{" "}
              {result.part.availability ?? "Availability missing"} ·{" "}
              {Object.keys(result.part.attributes).length ? "Configuration provided by source" : "Configuration missing"}
            </p>}
            {result.error && <><strong className="catalogue-warning">Row needs correction</strong><p>{result.error}</p></>}
            {stored && result.part && <p className="catalogue-warning">{rowRelationship(result.part, stored) === "duplicate"
              ? "Duplicate of a saved record. Keep the original." : "Conflicts with a saved record. This import cannot replace it."}</p>}
            {details && <>
              {details.duplicateOfLine !== undefined && <p className="catalogue-warning">Exact duplicate of row {details.duplicateOfLine}. Review and select only one.</p>}
              {details.offerCount > 1 && <p className="hint">{details.offerCount} distinct rows for this catalogue identity. Choose one reviewed row to save.</p>}
              {details.technical.length > 0 && <p className="catalogue-warning">Conflicting specifications: {details.technical.map(field => field.replace(/^specs\./, "")).join(", ")}. Verify the source before selecting a row.</p>}
              {details.priceVariation && <p className="hint">Reported prices differ. Amounts stay in their original currencies.</p>}
              {details.collision && <p className="catalogue-warning">Different source identifiers map to this catalogue identity. Check the originals before selecting.</p>}
            </>}
            <details className="disclosure" open={openRows.includes(index)} onToggle={event => {
              const open = event.currentTarget.open;
              setOpenRows(previous => {
                if (open === previous.includes(index)) return previous;
                return open ? [...previous, index] : previous.filter(row => row !== index);
              });
            }}><summary>Edit fields or view original row {draft.original.line}</summary>
              {openRows.includes(index) && <>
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
              </>}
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
        }}><option value="">Select permission</option>{rights.filter(item => training || item !== "synthetic").map(item => <option key={item} value={item}>{rightsLabels[item]}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={authorized} onChange={event => setAuthorized(event.target.checked)} />
          I have permission to store and use these records privately.</label>
        {ambiguousSelection && <p className="catalogue-warning" role="status">Select only one record per manufacturer, model and part number.</p>}
          <button className="button primary" disabled={!preview || saving || loading || !authorized || !permission || !confirmed.length ||
            confirmedKeys.length !== confirmed.length || ambiguousSelection || confirmedKeys.some(key => savedKeys.has(key))}>
          {saving ? "Saving…" : "Save " + confirmed.length + " reviewed records"}
        </button>
      </form>
    </Panel>}
    {error && <Feedback error>{error}</Feedback>}
    {notice && <Feedback>{notice}</Feedback>}
    <Panel title="Search your private catalogue" icon={Search} description="Identifier matches appear first. Similar text is a candidate for you to verify.">
      <label>Search reviewed records<input type="search" value={search} maxLength={320} onChange={event => setSearch(event.target.value)} /></label>
      <div className="fields two catalogue-filters">
        <label>Manufacturer filter<select value={manufacturer} onChange={event => setManufacturer(event.target.value)}>
          <option value="">All manufacturers</option>{manufacturers.map(value => <option key={value}>{value}</option>)}
        </select></label>
        <label>Category filter<select value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All categories</option>{categories.map(value => <option key={value}>{value}</option>)}
        </select></label>
      </div>
      {limited && <p className="hint">This view searches the first 2,000 reviewed records.</p>}
      {loading ? <p role="status">Loading your records…</p> : matches.length ?
        <PrivatePartMatches parts={matches} comparison={comparison} onToggle={id => setComparison(previous => previous.includes(id)
          ? previous.filter(value => value !== id) : previous.length < 2 ? [...previous, id] : previous)} /> :
        <Empty>{search || manufacturer || category ? "No matching reviewed records." : "There are no reviewed records to display."}</Empty>}
      {compared.length > 0 && <section aria-label="Private component comparison" className="divider stack">
        <div className="section-heading"><h3>Selected for comparison</h3>
          <button type="button" className="button quiet" onClick={() => setComparison([])}>Clear selection</button></div>
        <p className="hint">Choose up to two records. Imported descriptions and availability are source claims. Check fit in PartGraph.</p>
        <div className="grid two">
          {compared.map(part => <div key={part.id} className="catalogue-compare-item stack">
            <strong translate="no">{part.partNumber}</strong>
            <dl className="workstation-facts">
              <div><dt>Device</dt><dd>{part.manufacturer} · {part.model}</dd></div>
              <div><dt>Category</dt><dd>{part.category}</dd></div>
              {Object.entries(part.attributes).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
              <div><dt>Reported availability</dt><dd>{part.availability ?? "Unknown"}</dd></div>
              <div><dt>Reported price</dt><dd>{part.price && part.currency ? part.currency + " " + part.price : "Unknown"}</dd></div>
              <div><dt>Provenance</dt><dd>{part.source}{part.sourceReference && " · " + part.sourceReference}</dd></div>
              <div><dt>Private-use rights</dt><dd>{rightsLabels[part.rights]}</dd></div>
            </dl>
          </div>)}
        </div>
      </section>}
    </Panel>
  </div>;
}
