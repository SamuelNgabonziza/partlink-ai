"use client";

import Link from "next/link";
import { ArrowRight, Calculator, Compass, RotateCcw, Search } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { AssistantInput, AssistantResult, Task } from "../assistant/contracts";
import { readBrowserRanking } from "./use-part-adapt";
import { formatMoney } from "../workflow/quotation";
import type { Currency } from "../workflow/quotation";
import { Feedback, Panel } from "./ui";
import { AssistantMarketplaceResults } from "./assistant-marketplace-results";

const stages: { task: Task; label: string }[] = [
  { task: "identify", label: "Identify device" }, { task: "catalogue", label: "Find parts" },
  { task: "compatibility", label: "Check fit" }, { task: "alternatives", label: "Find alternatives" },
  { task: "offers", label: "Compare offers" }, { task: "estimate", label: "Estimate costs" },
];
const pretty = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).replaceAll("-", " ");
const example = "I can’t click with the touchpad on my Arcfield A14";

type Selection = Pick<AssistantInput, "modelId" | "partId" | "privatePartId" | "configuration" | "requestId" | "category">;
export function RepairAssistant({ owner, training, modelConsentAvailable }: { owner: string | undefined; training: boolean; modelConsentAvailable: boolean }) {
  const [message, setMessage] = useState("");
  const [selection, setSelection] = useState<Selection>({});
  const [contextLabel, setContextLabel] = useState("");
  const [recent, setRecent] = useState<{ question: string; summary: string }[]>([]);
  const conversation = useRef<AssistantInput["conversation"]>(undefined);
  const marketplaceContext = useRef<AssistantInput["marketplaceContext"]>(undefined);
  const [publicConsent, setPublicConsent] = useState(false);
  const [result, setResult] = useState<AssistantResult>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [useRanking, setUseRanking] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const openQuestion = useEffectEvent(() => {
    let question: string | null;
    let draft: string | null;
    try {
      question = sessionStorage.getItem("partlink.assistant.question");
      draft = sessionStorage.getItem("partlink.assistant.draft");
      sessionStorage.removeItem("partlink.assistant.question");
      sessionStorage.removeItem("partlink.assistant.draft");
    } catch { return; }
    if (question?.trim()) {
      setMessage(question.slice(0, 640));
      void ask(undefined, {}, undefined, question.slice(0, 640));
    } else if (draft?.trim()) setMessage(draft.slice(0, 640));
  });
  useEffect(() => {
    const frame = requestAnimationFrame(() => openQuestion());
    return () => cancelAnimationFrame(frame);
  }, []);

  async function ask(task?: Task, next: Selection = selection, estimate?: AssistantInput["estimate"], override?: string) {
    const text = (override ?? message).trim();
    if (!text) { setError("Enter a repair problem or choose an example to begin."); return; }
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setPending(true);
    try {
      const preferences = useRanking ? readBrowserRanking(owner) : undefined;
      const ranking = preferences?.enabled ? { ...preferences, enabled: true as const } : undefined;
      const response = await fetch("/api/assistant", { method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json", ...(owner ? { "X-PartLink-Account": owner } : {}) },
        body: JSON.stringify({ ...next, message: text, task, estimate, ranking, conversation: conversation.current,
          marketplaceContext: task ? undefined : marketplaceContext.current, sharePublicMarketplaceQuestion: publicConsent || undefined,
        } satisfies AssistantInput) });
      const body = await response.json() as { result?: AssistantResult; error?: string };
      if (controller.signal.aborted) return;
      if (!response.ok || !body.result) throw new Error(body.error || "The assistant could not complete this step.");
      setResult(body.result);
      setSelection(next);
      const reply = body.result;
      conversation.current = reply.conversation ?? conversation.current;
      if (!task) marketplaceContext.current = reply.marketplace?.filters;
      if (!task) setRecent(previous => [...previous, { question: text, summary: reply.followUp ? reply.summary + " " + reply.followUp : reply.summary }].slice(-4));
    } catch (issue) {
      if (!controller.signal.aborted) setError(issue instanceof Error ? issue.message : "The assistant is temporarily unavailable.");
    } finally { if (active.current === controller) { active.current = null; setPending(false); } }
  }

  function selectDevice(id: string, label: string) {
    setContextLabel(label);
    const next = { ...selection, modelId: id, privatePartId: undefined, configuration: undefined,
      category: result?.intent?.category ?? selection.category };
    void ask(selection.partId ? "compatibility" : "catalogue", next);
  }

  function selectPart(row: { label: string; partId?: string | undefined; modelId?: string | undefined; privatePartId?: string | undefined }) {
    setContextLabel(row.label);
    const next = { ...selection, modelId: selection.modelId ?? row.modelId, partId: row.partId, privatePartId: row.privatePartId };
    void ask(row.privatePartId || next.modelId ? "compatibility" : "identify", next);
  }

  function clear() {
    active.current?.abort();
    setPending(false); setSelection({}); setContextLabel(""); setMessage(""); setResult(undefined); setError(""); setRecent([]); conversation.current = undefined; marketplaceContext.current = undefined; setPublicConsent(false);
  }

  const assessment = result?.compatibility;
  const question = result?.clarification?.question;
  return <div className="stack repair-assistant">
    <header className="assistant-heading premium-section-heading">
      <div><h1>Repair assistant</h1><p>Ask about a repair, a replacement part, or published marketplace offers.</p></div>
      <Link className="button secondary" href={owner ? "/account/workspace" : "/guest"} prefetch={false}>Open workspace <ArrowRight size={16} aria-hidden /></Link>
    </header>
    <Panel title="How can we help with your repair?" icon={Compass} className="assistant-input">
      <form className="stack" onSubmit={event => { event.preventDefault(); void ask(); }}>
        {recent.slice(0, -1).length > 0 && <details className="disclosure">
          <summary>Earlier in this conversation</summary>
          <ol>{recent.slice(0, -1).map((turn, index) => <li key={index}><strong>{turn.question}</strong><p>{turn.summary}</p></li>)}</ol>
        </details>}
        <label htmlFor="repair-question">Repair problem or part number</label>
        <textarea id="repair-question" name="repair-question" value={message} onChange={event => setMessage(event.target.value)} required maxLength={640}
          placeholder="Ask about a repair, part, or marketplace offer" rows={3} aria-describedby="assistant-privacy" />
        <p className="hint" id="assistant-privacy">Leave out serial numbers, contact details, and passwords. The conversation is kept in this tab.</p>
        {modelConsentAvailable && <label className="check"><input type="checkbox" checked={publicConsent}
          onChange={event => setPublicConsent(event.target.checked)} />Use Gemini for this public marketplace conversation. Google receives the marketplace question and public filters. Keep private information out of the question.</label>}
        <div className="actions">
          <button type="submit" className="button primary" disabled={pending}><Search size={17} aria-hidden />{pending ? "Checking…" : "Get guidance"}</button>
          {training && <button type="button" className="button quiet" disabled={pending} onClick={() => { setContextLabel(""); setMessage(example); void ask(undefined, {}, undefined, example); }}>Try a synthetic example</button>}
          {(message || result) && <button type="button" className="button quiet" onClick={clear}><RotateCcw size={15} aria-hidden />Start over</button>}
        </div>
        <details className="disclosure"><summary>Personalization</summary>
          <label className="check"><input type="checkbox" checked={useRanking} onChange={event => setUseRanking(event.target.checked)} />Use my enabled PartAdapt preferences from this browser</label>
          <p className="hint">This sends the enabled preferences and confirmed feedback for the current workspace to PartLink for this request. Change or reset them in workspace settings.</p>
        </details>
      </form>
    </Panel>
    {error && <Feedback error>{error}</Feedback>}
    {result && <>
      <Panel title={result.label} className="assistant-result" icon={Compass}>
        <div className="stack" aria-live="polite">
          <div className="actions"><span className="assistant-badge">{result.marketplaceMode === "controlled" ? "Controlled model test" : result.marketplaceMode === "gemini" ? "Gemini-assisted marketplace" : result.mode === "local" ? "Local guidance" : "Model-assisted guidance"}</span>
            {contextLabel && <span className="assistant-context">Selection · {contextLabel}</span>}</div>
          <p>{result.summary}</p>
          {result.followUp && <p><strong>{result.followUp}</strong>{" "}<a href="#repair-question" onClick={() => document.getElementById("repair-question")?.focus()}>Reply</a></p>}
          {result.guidance && <p className="hint">{result.guidance}</p>}
          {result.marketplace && <AssistantMarketplaceResults result={result.marketplace} />}
          {result.identification && <div className="assistant-grid">
            {result.identification.models.map(row => <div className="assistant-card" key={row.id}><strong>{row.label}</strong><p>{row.detail}</p>
              <button className="button secondary" disabled={pending} onClick={() => selectDevice(row.id, row.label)}>Confirm {row.label}</button></div>)}
            {result.identification.parts.map(row => <div className="assistant-card" key={row.id}><strong>{row.label}</strong><p>{row.detail}</p>
              <button className="button secondary" disabled={pending} onClick={() => selectPart({ label: row.label, partId: row.id })}>Review {row.label}</button></div>)}
          </div>}
          {result.discovery && <div className="assistant-grid">{result.discovery.rows.map(row => <div className="assistant-card" key={row.privatePartId ?? row.partId}>
            <strong>{row.label}</strong><p>{row.model} · {row.source === "synthetic" ? "Synthetic example" : row.source === "reviewed" ? "Reviewed catalogue" : "Private catalogue"}</p>
            {row.personalization && <p className="hint">{row.personalization}</p>}
            <button className="button secondary" disabled={pending} onClick={() => selectPart(row)}>Check {row.label}</button>
          </div>)}</div>}
          {assessment && <div className="stack assistant-evidence">
            <p className={"verdict-hero " + assessment.verdict}><strong>{pretty(assessment.verdict)}</strong>{assessment.part && " · " + assessment.part}
              {assessment.provenance === "synthetic" && " · Synthetic evidence"}</p>
            {assessment.matching.length > 0 && <p><strong>Matches </strong>{assessment.matching.join(", ")}</p>}
            {assessment.conflicting.length > 0 && <p><strong>Conflicts </strong>{assessment.conflicting.join(", ")}</p>}
            {assessment.missing.length > 0 && <p><strong>Still needed </strong>{assessment.missing.join(", ")}</p>}
            <Evidence records={assessment.evidence} />
          </div>}
          {question && <section className="assistant-card assistant-question" aria-label="Configuration question">
            <h3>{question.label}</h3><p>{question.reason}</p>
            {question.personalization && <p className="hint">{question.personalization}</p>}
            <div className="actions">{question.options.map(value => <button type="button" className="button secondary" key={value} disabled={pending}
              onClick={() => void ask("compatibility", { ...selection, configuration: { ...selection.configuration, [question.field]: value } })}>{value}</button>)}</div>
          </section>}
          {result.alternatives && <div className="assistant-grid">{result.alternatives.rows.map(row => <div className="assistant-card" key={row.partId}>
            <strong>{row.label}</strong><p>{pretty(row.verdict)}{result.alternatives?.provenance === "synthetic" && " · Synthetic evidence"}</p>
            <p>{row.reason}</p>{row.personalization && <p className="hint">{row.personalization}</p>}<Evidence records={row.evidence} />
            {result.alternatives?.provenance !== "unavailable" && !selection.privatePartId && <button className="button secondary" disabled={pending}
              onClick={() => selectPart({ label: row.label, partId: row.partId })}>Check {row.label}</button>}
          </div>)}</div>}
          {result.offers && <div className="assistant-grid">
            {result.offers.requests.map(row => <div className="assistant-card" key={row.id}><strong>{row.model}</strong><p>{pretty(row.status)}{row.training && " · Synthetic request"}</p>
              <button className="button secondary" disabled={pending} onClick={() => void ask("offers", { ...selection, requestId: row.id })}>Compare offers for {row.model}</button></div>)}
            {result.offers.rows.map((row, i) => <div className="assistant-card" key={row.supplier + i}><strong>{row.supplier}</strong>
              <p>{row.part} · {formatMoney(row.landedMinor, row.currency)} landed</p><p>{pretty(row.eligibility)} · {row.fit ? pretty(row.fit) : "Verify fit"}</p>
              <p>{pretty(row.availability)} · {pretty(row.condition)}{row.deliveryDays !== null && " · " + row.deliveryDays + " delivery days"}</p>
              {row.personalization && <p className="hint">{row.personalization}</p>}
              {result.offers?.training && <p className="hint">Synthetic offer</p>}
              {row.eligibility === "selected" && <button className="button secondary" disabled={pending} onClick={() => void ask("estimate")}>Calculate from accepted offer</button>}
            </div>)}
          </div>}
          {result.estimate && <dl className="totals">
            <div><dt>Sourcing cost</dt><dd>{formatMoney(result.estimate.sourcingMinor, result.estimate.currency)}</dd></div>
            <div><dt>Total repair cost</dt><dd>{formatMoney(result.estimate.costMinor, result.estimate.currency)}</dd></div>
            {result.estimate.revenueMinor > 0 && <div><dt>Estimated profit</dt><dd>{formatMoney(result.estimate.profitMinor, result.estimate.currency)}</dd></div>}
          </dl>}
          <div className="actions assistant-links">{result.actions.map(action => <Link href={action.href} prefetch={false} key={action.href} className="button quiet">
            {action.label}{action.confirmation && <small>Approval in PartRadar</small>}
          </Link>)}</div>
        </div>
      </Panel>
      <nav className="actions assistant-stages" aria-label="Assistant steps">{stages.map(stage => <button type="button" key={stage.task}
        className="button secondary" aria-pressed={result.task === stage.task} disabled={pending} onClick={() => void ask(stage.task)}>{stage.label}</button>)}</nav>
    </>}
    {(result || message) && <EstimateForm pending={pending} onEstimate={data => void ask("estimate", selection, data)} />}

  </div>;
}

function Evidence({ records }: { records: NonNullable<AssistantResult["compatibility"]>["evidence"] }) {
  if (!records.length) return null;
  return <details className="disclosure"><summary>Review evidence</summary><ul>{records.map((item, i) => <li key={item.locator + i}>
    {item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.publisher} · {item.locator}</a> : <span>{item.publisher} · {item.locator}</span>}
    {" · " + pretty(item.disposition)}</li>)}</ul></details>;
}

function EstimateForm({ pending, onEstimate }: { pending: boolean; onEstimate: (entry: NonNullable<AssistantInput["estimate"]>) => void }) {
  return <details className="disclosure">
    <summary><Calculator size={16} aria-hidden /> Enter repair costs</summary>
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const read = (key: string) => String(fields.get(key) ?? "");
      onEstimate({ currency: read("currency") as Currency, quantity: read("quantity"), unitCost: read("unitCost"), transport: read("transport"),
        labourCost: read("labourCost"), partsCharge: read("partsCharge") });
    }}>
      <div className="fields two">
        <label>Currency<select name="currency"><option>UGX</option><option>USD</option><option>KES</option></select></label>
        <label>Quantity<input name="quantity" type="number" min={1} max={999} defaultValue={1} required /></label>
        <label>Part cost per unit<input name="unitCost" inputMode="decimal" maxLength={18} required /></label>
        <label>Delivery cost<input name="transport" inputMode="decimal" maxLength={18} defaultValue="0" required /></label>
        <label>Labour cost<input name="labourCost" inputMode="decimal" maxLength={18} defaultValue="0" required /></label>
        <label>Customer charge<input name="partsCharge" inputMode="decimal" maxLength={18} defaultValue="0" required /></label>
      </div>
      <div><button type="submit" className="button primary" disabled={pending}>Calculate estimate</button></div>
    </form>
  </details>;
}
