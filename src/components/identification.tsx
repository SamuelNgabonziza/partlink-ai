"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Camera, Focus, Laptop, RotateCw, Search, ShieldCheck } from "lucide-react";
import { extractLabelIdentifiers, identifyCandidates } from "../workflow/identification.ts";
import { useWorkspaceCatalogue } from "./workspace-catalogue";
import type { CropMargins } from "../workflow/ocr.ts";
import type { RankingPreferences } from "../workflow/part-adapt.ts";
import { Empty, Feedback, Panel, errorMessage } from "./ui";

type Candidates = ReturnType<typeof identifyCandidates>;
const noCrop: CropMargins = { left: 0, top: 0, right: 0, bottom: 0 };
const PrivateVisionMatches = dynamic(() => import("./private-vision-matches").then(module => module.PrivateVisionMatches));

async function exampleLabel(): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 270;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser could not generate a sample.");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 900, 270);
  ctx.fillStyle = "#17202a";
  ctx.font = "bold 48px monospace";
  ctx.fillText("ARCFIELD A14", 48, 88);
  ctx.font = "36px monospace";
  ctx.fillText("MODEL A14-100", 48, 150);
  ctx.fillText("PART AX-T14-201", 48, 208);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The sample could not be created.");
  return new File([blob], "synthetic-label.png", { type: "image/png" });
}

export function Identification({ initialQuery = "", onConfirm, ranking, privateOwner, recent = [] }: {
  initialQuery?: string;
  onConfirm: (modelId: string, candidates?: Candidates) => void;
  ranking?: RankingPreferences | undefined;
  privateOwner?: string | undefined;
  recent?: readonly string[];
}) {
  const [query, setQuery] = useState(initialQuery);
  const [privateLookup, setPrivateLookup] = useState({ text: initialQuery, source: "typed" as "typed" | "ocr" });
  const { catalogue, status: catalogueStatus } = useWorkspaceCatalogue();
  const [manual, setManual] = useState("");
  const [category, setCategory] = useState("");
  const [candidates, setCandidates] = useState<Candidates | null>(() => initialQuery ? identifyCandidates(catalogue, initialQuery, { ranking }) : null);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [imageTools, setImageTools] = useState<typeof import("../workflow/ocr.ts") | null>(null);
  const [margins, setMargins] = useState<CropMargins>(noCrop);
  const [rotation, setRotation] = useState(0);
  const [reading, setReading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scan, setScan] = useState<{ confidence: number; elapsedMs: number; passes: number } | null>(null);
  const [identifiers, setIdentifiers] = useState({ model: "", part: "" });
  const [issue, setIssue] = useState("");
  const [status, setStatus] = useState("");
  const preview = useRef<HTMLCanvasElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const imageRequest = useRef(0);

  useEffect(() => () => {
    pending.current?.abort();
    imageRequest.current++;
  }, []);
  useEffect(() => () => image?.close(), [image]);
  useEffect(() => {
    if (image && preview.current) imageTools?.drawCrop(image, margins, preview.current, rotation);
  }, [image, imageTools, margins, rotation]);

  function clearMatches() {
    setScan(null);
    setCandidates(null);
    setPrivateLookup({ text: "", source: "typed" });
  }

  function searchFor(text: string) {
    if (pending.current) {
      cancelScan();
      setStatus("Scan cancelled. Your crop is still here.");
    }
    setScan(null);
    setCandidates(identifyCandidates(catalogue, text, { ranking }));
    if (privateOwner) setPrivateLookup({ text, source: "typed" });
  }

  async function loadImage(getFile: () => File | Promise<File>) {
    const request = ++imageRequest.current;
    setReading(true);
    setIssue("");
    setStatus("");
    setImage(null);
    clearMatches();
    try {
      const tools = imageTools ?? await import("../workflow/ocr.ts").catch(() => {
        throw new Error("Image tools could not load. Check the connection and try again. Typed search still works.");
      });
      if (request !== imageRequest.current) return;
      const bitmap = await tools.decodeLabel(await getFile());
      if (request !== imageRequest.current) { bitmap.close(); return; }
      setImageTools(tools);
      setMargins(noCrop);
      setRotation(0);
      setImage(bitmap);
    } catch (error) {
      if (request === imageRequest.current) setIssue(errorMessage(error));
    } finally {
      if (request === imageRequest.current) setReading(false);
    }
  }

  async function scanImage() {
    if (!preview.current || !imageTools || pending.current) return;
    setIssue("");
    setStatus("");
    if (!navigator.onLine) {
      setIssue("Reconnect to load the reader and retry. Typed search still works.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setScanning(true);
    setScan(null);
    setCandidates(null);
    try {
      const result = await imageTools.recogniseLabel(preview.current, controller.signal, read => {
        const first = identifyCandidates(catalogue, read.text, { source: "ocr" });
        const hasFieldLabel = /\b(?:MODEL|PART|P\s*\/\s*N)\b/i.test(read.text);
        return read.confidence < 65 || !hasFieldLabel || first.needsReview || !first.models.some(item => item.strength === "identifier");
      });
      if (controller.signal.aborted) return;
      setScan({ confidence: result.confidence, elapsedMs: result.elapsedMs, passes: result.passes });
      setIdentifiers(extractLabelIdentifiers(result.text));
      setCandidates(identifyCandidates(catalogue, result.text, { source: "ocr", ranking }));
      if (privateOwner) setPrivateLookup({ text: result.text, source: "ocr" });
    } catch {
      if (!controller.signal.aborted) setIssue("Label reading did not finish. Check the connection, retry this crop, or use typed search.");
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        if (!controller.signal.aborted) setScanning(false);
      }
    }
  }

  function cancelScan() {
    pending.current?.abort();
    pending.current = null;
    setScanning(false);
  }

  return <>
    <div className="grid identify-grid">
      <Panel title="Search for your device" icon={Focus} description="PartVision searches by model, part number or repair description.">
        <form className="stack" onSubmit={event => {
          event.preventDefault();
          searchFor(query);
        }}>
          <label>Model, part number or request
            <input ref={search} className="focus-search" name="catalogue-query" autoComplete="off" spellCheck={false} type="search" value={query}
              maxLength={320} required placeholder="Enter the identifier printed on the label"
              onChange={event => { setQuery(event.target.value); clearMatches(); }} />
          </label>
          <button className={image || candidates?.models.length === 1 ? "button secondary" : "button primary"}><Search size={17} aria-hidden />Find matches</button>
        </form>
        {catalogueStatus === "fixture" && <div className="examples divider"><span>Synthetic examples</span>{["Arcfield A14", "AX-T14-201", "Keyboard keys stopped working"].map(value =>
          <button key={value} type="button" className="example" onClick={() => { setQuery(value); searchFor(value); }}>{value}</button>)}</div>}
        {recent.some(id => catalogue.models.some(model => model.id === id)) && <div className="examples divider"><span>Recent confirmed devices</span>
          {recent.flatMap(id => {
            const model = catalogue.models.find(item => item.id === id);
            return model ? [<button key={id} type="button" className="example" onClick={() => {
              setQuery(model.name); searchFor(model.name);
            }}>{model.name}</button>] : [];
          })}
        </div>}
      </Panel>
      <Panel title="Browser-local OCR" icon={Camera} className="ocr-workstation" description="Use a device or part label. Crop away the serial number before reading it.">
        <details className="disclosure"><summary>Scan a device label</summary>
        <div className="stack">
          <label>Label image
            <input id="label-image" className="file" type="file" accept="image/png,image/jpeg,image/webp" disabled={reading || scanning}
              onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void loadImage(() => file);
              }} />
          </label>
          <div className="actions">
            <label className="button secondary camera-upload"><Camera size={17} aria-hidden />Use camera
              <input className="sr-only" type="file" capture="environment" accept="image/*" disabled={reading || scanning}
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void loadImage(() => file);
                }} />
            </label>
            {catalogueStatus === "fixture" && <button type="button" className="button secondary" onClick={() => void loadImage(exampleLabel)} disabled={reading || scanning}>
              <Camera size={17} aria-hidden />Use a synthetic label
            </button>}
          </div>
          <p className="privacy-note"><ShieldCheck size={16} aria-hidden />PNG, JPEG or WebP up to 8 MB. The photo stays in this browser.</p>
          {reading && <Feedback>Opening image…</Feedback>}
          {image && <>
            <canvas ref={preview} className="crop-preview" role="img" aria-label="Cropped label preview" />
            <button type="button" className="button secondary" disabled={scanning} onClick={() => {
              setRotation(previous => (previous + 1) % 4);
              setMargins(noCrop);
              clearMatches();
            }}><RotateCw size={16} aria-hidden />Rotate clockwise</button>
            <fieldset disabled={scanning} className="range-grid">
              <legend>Trim image edges</legend>
              {(["left", "top", "right", "bottom"] as const).map(side =>
                <label key={side}><span><span className="capital">{side}</span> {margins[side]}%</span>
                  <input type="range" aria-label={"Trim " + side} min="0" max="45" value={margins[side]}
                    onChange={event => {
                      setMargins(previous => ({ ...previous, [side]: Number(event.target.value) }));
                      clearMatches();
                    }} />
                </label>)}
            </fieldset>
            <button type="button" className={scanning || candidates?.models.length === 1 ? "button secondary" : "button primary"} onClick={() => {
              if (scanning) {
                cancelScan();
                setStatus("Scan cancelled. Your crop is still here.");
              } else void scanImage();
            }}>{scanning ? "Cancel scan" : "Read cropped label"}</button>
            {scanning && <Feedback>Reading the crop on this device. The first scan may take a minute to load the label reader.</Feedback>}
          </>}
          {scan && <form className="stack divider" onSubmit={event => {
            event.preventDefault();
            searchFor([identifiers.model.trim(), identifiers.part.trim()].filter(Boolean).join(" "));
          }}>
            <p className="hint">Check each extracted identifier against the printed label. Leave uncertain fields blank.</p>
            <div className="fields two">
              <label>Extracted model identifier<input value={identifiers.model} maxLength={80}
                onChange={event => setIdentifiers(previous => ({ ...previous, model: event.target.value }))} /></label>
              <label>Extracted part identifier<input value={identifiers.part} maxLength={80}
                onChange={event => setIdentifiers(previous => ({ ...previous, part: event.target.value }))} /></label>
            </div>
            <button type="submit" className="button secondary" disabled={!identifiers.model.trim() && !identifiers.part.trim()}>Search edited identifiers</button>
          </form>}
          {status && <Feedback>{status}</Feedback>}
          {issue && <Feedback error>{issue}</Feedback>}
        </div>
        </details>
      </Panel>
    </div>
    {privateOwner && (privateLookup.text.trim()
      ? <PrivateVisionMatches owner={privateOwner} query={privateLookup.text} source={privateLookup.source} />
      : <p className="hint">Your reviewed imports appear in PartVision search. <Link href="/account/catalogue" prefetch={false}>Open CatalogAI</Link></p>)}
    {candidates && <Panel title="Candidate matches" icon={Laptop} className="vision-results" description="Check the label and confirm the model before checking a part.">
      <div role="status" className="candidate-summary">
        <span className="sr-only">{candidates.models.length === 1 ? "One model matched." :
          candidates.models.length > 1 ? candidates.models.length + " models matched." : "No matching models."}</span>
        {scan && <details className="disclosure">
          <summary>How the label was read</summary>
          <p>First-pass OCR score {Math.round(scan.confidence)} / 100 · {scan.elapsedMs} ms. {scan.passes === 2 && "An enhanced crop was also checked. "}Verify the printed identifiers.</p>
        </details>}
        {candidates.ambiguous && <p>Several identifiers matched. Choose the one you can verify.</p>}
        {candidates.inferredCategory && <p>The request suggests a {candidates.inferredCategory}. Confirm the device and review the component before checking fit.</p>}
        {!candidates.ambiguous && candidates.needsReview && <p>This suggestion needs a check against the printed label.</p>}
        {candidates.parts.length > 0 && <p>Part identifiers: {candidates.parts.map(part => part.partNumber).join(", ")}.</p>}
        {candidates.partMatches.filter(item => item.personalization.reason).map(item =>
          <p className="hint" key={item.part.id}>{item.part.partNumber} · {item.personalization.reason}</p>)}
        {candidates.partMatches.some(item => item.method === "ocr-correction") && <p>Possible OCR correction: {candidates.partMatches.filter(item => item.method === "ocr-correction").map(item => item.part.partNumber).join(", ")}. Verify each character.</p>}
      </div>
      {candidates.models.length ? <ul className="item-list candidate-rows">
        {candidates.models.map(candidate => <li key={candidate.id}>
          <span><strong>{candidate.label}</strong><small>{candidate.strength === "identifier" ? "Catalogue identifier match" :
            candidate.strength === "ocr-correction" ? "Possible OCR correction · verify label" :
              candidate.strength === "short-token" ? "Short identifier · verify label" : "Part reference · verify model"}</small>
            <small translate="no">{catalogue.models.find(model => model.id === candidate.id)?.aliases.join(" · ")}</small>
            {candidate.learned && <small>{candidate.learned === "correction" ? "Ranked using your confirmed correction" :
              candidate.learned === "confirmed" ? "Previously confirmed device" : "Ranked using your manufacturer preference"}</small>}</span>
          <button className={candidates.models.length === 1 ? "button primary" : "button secondary"}
            onClick={() => onConfirm(candidate.id, candidates)}>Confirm {candidate.label}</button>
        </li>)}
      </ul> : <Empty>{catalogueStatus === "empty" ? "No reviewed device catalogue has been published yet. You can scan your label or continue with an unlisted device." :
        catalogueStatus === "unavailable" ? "The reviewed catalogue is unavailable right now. You can scan your label or continue with an unlisted device." :
          "No reviewed model matched. Try the full identifier or continue with an unlisted device."}</Empty>}
      <button type="button" className="button quiet" onClick={() => search.current?.focus()}>Refine search</button>
    </Panel>}
    <details className="disclosure"><summary>Choose a model from the list</summary>
      <form className="stack" onSubmit={event => {
        event.preventDefault();
        if (manual) onConfirm(manual, candidates?.models.some(item => item.id === manual) ? candidates : undefined);
      }}>
        <label>Device family
          <select value={category} onChange={event => { setCategory(event.target.value); setManual(""); }}>
            <option value="">All device families</option>
            {catalogue.families.map(family => <option key={family.id} value={family.id}>{family.name}</option>)}
          </select>
        </label>
        <label>Choose manually
          <select required value={manual} onChange={event => setManual(event.target.value)}>
            <option value="">Select a catalogue model</option>
            {catalogue.models.filter(model => !category || model.familyId === category).map(model =>
              <option key={model.id} value={model.id}>{model.name}</option>)}
            <option value="uncatalogued">My device is outside the catalogue</option>
          </select>
        </label>
        <button className="button secondary" disabled={!manual}>Confirm selection</button>
      </form>
    </details>
  </>;
}
