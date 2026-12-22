"use client";

import Link from "next/link";
import { Calculator, ChevronsLeft, Ellipsis, MessageCircle, Plus, Send, Shield } from "lucide-react";
import Image from "next/image";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import type { AssistantInput, AssistantResult, Task } from "../assistant/contracts";
import { readBrowserRanking } from "./use-part-adapt";
import { formatMoney } from "../workflow/quotation";
import type { Currency } from "../workflow/quotation";
import { asksForFitEvidence } from "../assistant/evidence-follow-up";
import { Brand } from "./brand";
import { Feedback } from "./ui";
import { AssistantMarketplaceResults } from "./assistant-marketplace-results";

const pretty = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).replaceAll("-", " ");
const example = "I can’t click with the touchpad on my Arcfield A14";

type ChatTurn = {
  question: string; summary?: string | undefined; attribution?: string | undefined; keepPublicSummary?: boolean;
  marketplaceAction?: { href: string; label: string } | undefined;
};

function publicMarketplaceAction(action: ChatTurn["marketplaceAction"]) {
  return action && /^\/supplier-offers(?:\?[^\s#]*)?$/.test(action.href) && action.href.length <= 1000 &&
    typeof action.label === "string" && action.label.length <= 80 ? action : undefined;
}
type SavedChat = {
  id: string; title: string; turns: ChatTurn[];
  conversation?: AssistantInput["conversation"]; marketplace?: AssistantInput["marketplaceContext"];
};

type Selection = Pick<AssistantInput, "modelId" | "partId" | "privatePartId" | "configuration" | "requestId" | "category">;
export function RepairAssistant({ owner, training, modelConsentAvailable, profileName, headerActions }: { owner: string | undefined; training: boolean; modelConsentAvailable: boolean; profileName?: string | undefined; headerActions: ReactNode }) {
  const [message, setMessage] = useState("");
  const [selection, setSelection] = useState<Selection>({});
  const [contextLabel, setContextLabel] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [history, setHistory] = useState<SavedChat[]>([]);
  const [chatId, setChatId] = useState("");
  const [desktop, setDesktop] = useState(false);
  const [desktopHistory, setDesktopHistory] = useState(true);
  const [mobileHistory, setMobileHistory] = useState(false);
  const historyTrigger = useRef<HTMLButtonElement>(null);
  const historyDialog = useRef<HTMLDialogElement>(null);
  const drawer = desktop ? desktopHistory : mobileHistory;
  useEffect(() => {
    const viewport = window.matchMedia("(min-width: 1000px)");
    const sync = () => { setDesktop(viewport.matches); setMobileHistory(false); };
    const frame = requestAnimationFrame(sync);
    viewport.addEventListener("change", sync);
    return () => { cancelAnimationFrame(frame); viewport.removeEventListener("change", sync); };
  }, []);
  useEffect(() => {
    const dialog = historyDialog.current;
    if (!dialog) return;
    if (mobileHistory && !dialog.open) dialog.showModal();
    if (!mobileHistory && dialog.open) dialog.close();
  }, [desktop, mobileHistory]);

  function toggleHistory() {
    if (desktop) setDesktopHistory(open => !open);
    else setMobileHistory(open => !open);
  }
  function closeHistory() {
    if (desktop) setDesktopHistory(false);
    else setMobileHistory(false);
    historyTrigger.current?.focus();
  }
  function newChat() {
    clear();
    setMobileHistory(false);
    requestAnimationFrame(() => document.getElementById("repair-question")?.focus());
  }
  const [attachment, setAttachment] = useState<File>();
  const [preview, setPreview] = useState("");
  const [attachmentMenu, setAttachmentMenu] = useState(false);
  const [scanning, setScanning] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const scope = owner ?? "guest";
  const storageKey = "partlink.chat.tab.v1." + scope;
  const deviceHistoryKey = "partlink.chat.device.v1." + scope;
  const consentKey = "partlink.chat.public-ai.v2." + scope;
  const [deviceHistory, setDeviceHistory] = useState(false);
  const attachmentRequest = useRef<AbortController | null>(null);
  const conversation = useRef<AssistantInput["conversation"]>(undefined);
  const marketplaceContext = useRef<AssistantInput["marketplaceContext"]>(undefined);
  const [publicConsent, setPublicConsent] = useState(false);
  const [result, setResult] = useState<AssistantResult>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [pendingText, setPendingText] = useState("");

  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); attachmentRequest.current?.abort(); }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const preferences = owner ? localStorage : sessionStorage;
        setPublicConsent(preferences.getItem(consentKey) === "yes");
        const device = owner ? localStorage.getItem(deviceHistoryKey) : null;
        setDeviceHistory(device !== null);
        const raw = device ?? sessionStorage.getItem(storageKey);
        if (raw && raw.length < 120_000) {
          const saved: SavedChat[] = JSON.parse(raw);
          if (Array.isArray(saved)) setHistory(saved.slice(0, 12));
        }
      } catch { /* History remains available for this page. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [consentKey, deviceHistoryKey, owner, storageKey]);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [turns, result, pending]);
  useEffect(() => {
    if (!attachment) return;
    const url = URL.createObjectURL(attachment);
    const frame = requestAnimationFrame(() => setPreview(url));
    return () => { cancelAnimationFrame(frame); URL.revokeObjectURL(url); };
  }, [attachment]);

  function saveHistory(next: SavedChat[]) {
    const bounded = next.slice(0, 12);
    setHistory(bounded);
    try {
      const saved = JSON.stringify(bounded);
      sessionStorage.setItem(storageKey, saved);
      if (deviceHistory) localStorage.setItem(deviceHistoryKey, saved);
    } catch {
      setDeviceHistory(false);
      setError("Browser storage is unavailable. Keep this tab open to continue the conversation.");
    }
  }

  function changeHistoryPreference(enabled: boolean) {
    try {
      if (enabled) localStorage.setItem(deviceHistoryKey, JSON.stringify(history));
      else localStorage.removeItem(deviceHistoryKey);
      setDeviceHistory(enabled);
    } catch { setError("The browser could not update your history preference."); }
  }

  function changeConsent(enabled: boolean) {
    setPublicConsent(enabled);
    try {
      const preferences = owner ? localStorage : sessionStorage;
      if (enabled) preferences.setItem(consentKey, "yes");
      else preferences.removeItem(consentKey);
    } catch { /* The choice still applies for this page. */ }
  }

  function selectChat(chat: SavedChat) {
    clear();
    setChatId(chat.id);
    setTurns(chat.turns);
    conversation.current = chat.conversation;
    marketplaceContext.current = chat.marketplace;
    setMobileHistory(false);
  }

  async function readAttachment() {
    if (!attachment || attachmentRequest.current) return;
    const controller = new AbortController();
    attachmentRequest.current = controller;
    setScanning(true); setError("");
    try {
      const tools = await import("../workflow/ocr.ts");
      const bitmap = await tools.decodeLabel(attachment);
      const canvas = document.createElement("canvas");
      try { tools.drawCrop(bitmap, { left: 0, right: 0, top: 0, bottom: 0 }, canvas); }
      finally { bitmap.close(); }
      const scan = await tools.recogniseLabel(canvas, controller.signal, result => result.confidence < 65);
      if (controller.signal.aborted) return;
      const { extractLabelIdentifiers } = await import("../workflow/identification.ts");
      const { model, part } = extractLabelIdentifiers(scan.text);
      if (!model && !part) throw new Error("No model or part identifier was read. Try a closer photo or type it.");
      if (!controller.signal.aborted) setMessage([message.trim(), model && "Model: " + model, part && "Part: " + part].filter(Boolean).join(" ").slice(0, 640));
    } catch (issue) {
      if (!controller.signal.aborted) setError(issue instanceof Error ? issue.message : "The image could not be read.");
    } finally {
      if (attachmentRequest.current === controller) { attachmentRequest.current = null; setScanning(false); }
    }
  }
  async function ask(task?: Task, next: Selection = selection, estimate?: AssistantInput["estimate"], override?: string) {
    if (active.current) return;
    const text = (override ?? (message.trim() || (task ? turns.at(-1)?.question : "")) ?? "").trim();
    if (!text) { setError("Enter a message to begin."); return; }
    const id = chatId || crypto.randomUUID();
    setChatId(id);
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setPending(true);
    setPendingText(task ? "" : text);
    try {
      const preferences = owner ? readBrowserRanking(owner) : undefined;
      const ranking = preferences?.enabled ? { ...preferences, enabled: true as const } : undefined;
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(22_000)]);
      const response = await fetch("/api/assistant", { method: "POST", signal,
        headers: { "Content-Type": "application/json", ...(owner ? { "X-PartLink-Account": owner } : {}) },
        body: JSON.stringify({ ...next, message: text, task, estimate, ranking, conversation: conversation.current,
          marketplaceContext: task ? undefined : marketplaceContext.current, sharePublicMarketplaceQuestion: publicConsent || undefined,
        } satisfies AssistantInput) }).catch(() => {
        throw new Error("Could not reach PartLink AI. Your message is still here. Try sending it again.");
      });
      const body = await response.json().catch(() => null) as { result?: AssistantResult; error?: string } | null;
      if (controller.signal.aborted) return;
      if (!response.ok || !body?.result) throw new Error(body?.error ||
        "PartLink AI could not respond. Your message is still here. Try sending it again.");
      setResult(body.result);
      setSelection(next);
      const reply = body.result;
      conversation.current = reply.conversation ?? conversation.current;
      if (!task) marketplaceContext.current = reply.marketplace?.filters;
      const attribution = reply.marketplaceMode === "gemini" || reply.conversationModelId ? "Gemini" : reply.marketplaceMode === "controlled" ? "Controlled model test" : reply.mode === "local" ? "Local guidance" : "Model-assisted guidance";
      const keepPublicSummary = !next.privatePartId && !next.requestId && !estimate && Boolean(reply.marketplace || reply.conversation || reply.usedTools.length === 1 && reply.usedTools[0] === "understand");
      const marketplaceAction = reply.marketplace ? publicMarketplaceAction(reply.actions.find(action => action.kind === "sourcing" && !action.confirmation)) : undefined;
      const entry = { question: text, summary: reply.summary + (reply.followUp ? " " + reply.followUp : ""), attribution, keepPublicSummary, marketplaceAction };
      const nextTurns = task && turns.length ? [...turns.slice(0, -1), entry] : [...turns, entry].slice(-20);
      setTurns(nextTurns);
      if (!task) setMessage("");
      const saved = nextTurns.map(item => ({
        question: item.question,
        summary: item.keepPublicSummary ? item.summary?.slice(0, 1600) : undefined,
        keepPublicSummary: item.keepPublicSummary ?? false,
        marketplaceAction: publicMarketplaceAction(item.marketplaceAction),
        attribution: item.attribution,
      }));
      saveHistory([{ id, title: history.find(item => item.id === id)?.title ?? nextTurns[0]!.question.slice(0, 65),
        turns: saved, conversation: conversation.current, marketplace: marketplaceContext.current }, ...history.filter(item => item.id !== id)]);
    } catch (issue) {
      if (!controller.signal.aborted) setError(issue instanceof Error ? issue.message : "The assistant is temporarily unavailable.");
    } finally { if (active.current === controller) { active.current = null; setPending(false); } }
  }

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
    active.current = null;
    setPendingText("");
    setPending(false); setSelection({}); setContextLabel(""); setMessage(""); setResult(undefined); setError(""); setTurns([]); setChatId(""); conversation.current = undefined; marketplaceContext.current = undefined; setAttachment(undefined); attachmentRequest.current?.abort();
  }

  const assessment = result?.compatibility;
  const question = result?.clarification?.question;
  const historyContents = <>
    <div className="chat-history-toolbar">
      <button type="button" className="chat-new" onClick={newChat}><Plus size={24} aria-hidden /> New chat</button>
      <button type="button" className="chat-icon" aria-label="Close conversation history" onClick={closeHistory}><ChevronsLeft size={23} aria-hidden /></button>
    </div>
    <h2>Chats</h2>
    <ul>{history.map(chat => <li key={chat.id}>
      <button className="chat-history-item" type="button" aria-current={chat.id === chatId ? "true" : undefined} onClick={() => selectChat(chat)}>
        <MessageCircle size={23} aria-hidden /><span>{chat.title}</span>
      </button>
      <details className="chat-history-actions">
        <summary aria-label={"Manage " + chat.title}><Ellipsis size={20} aria-hidden /></summary>
        <div>
          <button type="button" aria-label={"Rename " + chat.title} onClick={event => {
            const menu = event.currentTarget.closest("details");
            const title = window.prompt("Name this conversation", chat.title)?.trim().slice(0, 65);
            if (title) saveHistory(history.map(item => item.id === chat.id ? { ...item, title } : item));
            if (menu) { menu.open = false; menu.querySelector("summary")?.focus(); }
          }}>Rename</button>
          <button type="button" aria-label={"Delete " + chat.title} onClick={event => {
            const menu = event.currentTarget.closest("details");
            if (window.confirm("Delete this saved conversation?")) {
              if (chat.id === chatId) clear();
              saveHistory(history.filter(item => item.id !== chat.id));
              document.querySelector<HTMLButtonElement>(".chat-new")?.focus();
            } else if (menu) { menu.open = false; menu.querySelector("summary")?.focus(); }
          }}>Delete</button>
        </div>
      </details>
    </li>)}</ul>
    {!history.length && <p>No conversations yet.</p>}
    {owner && <label className="chat-local-note"><input type="checkbox" checked={deviceHistory}
      onChange={event => changeHistoryPreference(event.currentTarget.checked)} /> Save chats on this device</label>}
    <p className="chat-local-note">{deviceHistory ? "Saved in this browser for this account. Chats do not sync." : "History stays in this browser tab."}</p>
  </>;
  return <div className="chat-workspace" data-history-open={desktop && drawer}>
    <header className="chat-header">
      <h1><Brand /></h1>
      <div className="chat-header-controls">
        <button type="button" className="chat-history-toggle" ref={historyTrigger} aria-label="Conversation history" aria-expanded={drawer} aria-controls="chat-history" onClick={toggleHistory}>
          <span>History</span><span className="chat-switch" aria-hidden />
        </button>
        <div className="chat-header-account">{headerActions}</div>
      </div>
    </header>
    {desktop ? <aside id="chat-history" hidden={!drawer} className="chat-history" aria-label="Conversation history">{historyContents}</aside> :
      <dialog id="chat-history" ref={historyDialog} className="chat-history" aria-label="Conversation history"
        onClose={() => setMobileHistory(false)} onClick={event => { if (event.target === event.currentTarget) closeHistory(); }}>
        <div>{historyContents}</div>
      </dialog>}
    {!(desktop && drawer) && <button type="button" className="chat-new chat-new-collapsed" onClick={newChat}><Plus size={19} aria-hidden /> New chat</button>}
      <div className="chat-timeline" ref={scroller} tabIndex={0} aria-label="Conversation">
        <p className="chat-reply chat-welcome">{profileName ? "Hi " + profileName + ". How can I help you today?" : "How can I help you today?"}</p>
        {turns.map((turn, index) => <div className="chat-turn" key={index}>
          <p className="chat-user">{turn.question}</p>
          {(index !== turns.length - 1 || !result) && <div className="chat-reply">
            {turn.attribution && <span className="assistant-badge chat-attribution">{turn.attribution}</span>}
            <p>{turn.summary ?? "This detailed reply was kept in the original page only."}</p>
            {(() => {
              const action = publicMarketplaceAction(turn.marketplaceAction);
              return action ? <Link href={action.href} prefetch={false}>{action.label}</Link> : null;
            })()}
          </div>}
        </div>)}
        {result && <article className="chat-reply" aria-label="PartLink AI response">
        <div className="stack" aria-live="polite">
          <div className="actions chat-attribution-row"><span className={"assistant-badge" + (contextLabel ? "" : " chat-attribution")}>{result.marketplaceMode === "controlled" ? "Controlled model test" : result.marketplaceMode === "gemini" ? "Gemini-assisted marketplace" : result.mode === "local" ? "Local guidance" : "Model-assisted guidance"}</span>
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
            <Evidence key={turns.length} records={assessment.evidence} expanded={asksForFitEvidence(turns.at(-1)?.question ?? "")} />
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
          <div className="actions assistant-links">{result.actions.map(action => <Link href={action.href} prefetch={false} key={action.href}>
            {action.label}{action.confirmation && <small>Approval in PartRadar</small>}
          </Link>)}</div>
        </div>
      </article>}
      {result?.task === "estimate" && !result.estimate && <EstimateForm pending={pending} onEstimate={data => void ask("estimate", selection, data)} />}
      {pending && pendingText && <p className="chat-user chat-pending-user">{pendingText}</p>}
      {pending && <p role="status" className="chat-reply">PartLink AI is working…</p>}
      {error && <Feedback error>{error}</Feedback>}
      </div>
    <form className="chat-composer" onSubmit={event => { event.preventDefault(); void ask(); }}>
      {attachment && <div className="chat-attachment">
        {preview && <Image src={preview} width={56} height={56} unoptimized alt="Selected label preview" />}
        <span>{attachment.name}</span>
        <button className="button secondary" type="button" disabled={scanning} onClick={() => void readAttachment()}>{scanning ? "Reading…" : "Read label on this device"}</button>
        <button className="button quiet" type="button" onClick={() => { attachmentRequest.current?.abort(); setAttachment(undefined); setPreview(""); }}>Remove</button>
      </div>}
      {scanning && <Feedback>The first scan may take a minute to load the label reader. Your image stays on this device.</Feedback>}
      {attachmentMenu && <div className="chat-attachment-menu">
        <button type="button" className="button secondary" onClick={() => fileInput.current?.click()}>Select label image</button>
        <p className="hint">PNG, JPEG or WebP, up to 8 MB. Images stay on this device. PDF and document reading is unavailable.</p>
      </div>}
      <input type="file" accept="image/png,image/jpeg,image/webp" hidden ref={fileInput} onChange={event => {
        const file = event.target.files?.[0]; event.target.value = "";
        if (!file) return;
        if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
          setError("Choose a PNG, JPEG or WebP image up to 8 MB."); return;
        }
        attachmentRequest.current?.abort(); setPreview(""); setAttachment(file); setAttachmentMenu(false); setError("");
      }} />
      <div className="chat-input-row">
        <button type="button" className="button quiet" aria-label="Add attachment" aria-expanded={attachmentMenu} onClick={() => setAttachmentMenu(!attachmentMenu)}><Plus size={23} aria-hidden /></button>
        <label htmlFor="repair-question" className="sr-only">Message PartLink AI</label>
        <textarea id="repair-question" name="repair-question" value={message} onChange={event => setMessage(event.target.value)} maxLength={640}
          placeholder="Ask PartLink anything..." rows={1} onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
              event.preventDefault(); if (message.trim()) void ask();
            }
          }} />
        <button type="submit" className="button primary" aria-label="Send message" disabled={pending || !message.trim()}><Send size={27} aria-hidden /></button>
      </div>
      <div className="chat-privacy"><Shield size={22} aria-hidden /><span>Share public information only.</span>
      {modelConsentAvailable && <details className="chat-consent"><summary>AI preferences</summary>
        <label className="check"><input type="checkbox" checked={publicConsent} onChange={event => {
          changeConsent(event.currentTarget.checked);
          const menu = event.currentTarget.closest("details");
          if (menu) { menu.open = false; menu.querySelector("summary")?.focus(); }
        }} />
          Use Gemini for eligible public questions. Google may review free-tier prompts and use them to improve its services. Share public information only.</label>
      </details>}
      </div>
      {training && <button type="button" className="button quiet" disabled={pending} onClick={() => void ask(undefined, {}, undefined, example)}>Try a synthetic example</button>}
    </form>
  </div>;
}

function Evidence({ records, expanded }: { records: NonNullable<AssistantResult["compatibility"]>["evidence"]; expanded?: boolean }) {
  if (!records.length) return null;
  return <details className="disclosure" open={expanded || undefined}><summary>Review evidence</summary><ul>{records.map((item, i) => <li key={item.locator + i}>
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
