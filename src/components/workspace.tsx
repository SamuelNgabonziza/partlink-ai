"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { Activity, ArrowRight, Bookmark, Camera, Check, Clock3, HardDrive, Laptop, LayoutGrid, Plus, Search, Settings, Wrench } from "lucide-react";
import { catalogue, describeModel } from "../workflow/demo-catalogue.ts";
import { newRepair } from "../workflow/repair-draft.ts";
import type { RepairDraft } from "../workflow/repair-draft.ts";
import type { identifyCandidates } from "../workflow/identification.ts";
import { defaultRanking, learnCorrection } from "../workflow/part-adapt.ts";
import type { RankingPreferences } from "../workflow/part-adapt.ts";
import { calculateQuote, currencies, formatMoney, isCurrency, parseQuantity } from "../workflow/quotation.ts";
import { rememberDevice, saveRepair } from "../workflow/storage.ts";
import type { Preferences, SavedJob, Workspace as WorkspaceData } from "../workflow/storage.ts";
import { Identification } from "./identification";
import { Empty, Feedback, Panel, errorMessage } from "./ui";
import { deleteWorkspace, updateWorkspace, useWorkspace } from "./use-workspace";
import { AppearancePicker, AppearanceToggle, setAppearance } from "./appearance";
import { Brand } from "./brand";
import { ModuleCards } from "./module-cards";
import type { ModuleId } from "./module-cards";
import { loadRepairStage, RepairStage } from "./repair-stage";

const quoteStage = loadRepairStage(() => import("./quote-panel").then(module => module.QuotePanel));
const sourcingStage = loadRepairStage(() => import("./sourcing").then(module => module.Sourcing));
const fitStage = loadRepairStage(() => import("./compatibility-panel").then(module => module.CompatibilityPanel));
let dateLabel: Intl.DateTimeFormat | undefined;
const hydrationSubscription = () => () => {};

const navigation = [
  { id: "dashboard", label: "Overview", icon: LayoutGrid },
  { id: "job", label: "Repair job", icon: Wrench },
  { id: "history", label: "History", icon: Clock3 },
  { id: "settings", label: "Settings", icon: Settings },
] as const;
type View = typeof navigation[number]["id"];
const steps = ["Identify device", "Check compatibility", "Supplier enquiry", "Repair quotation"] as const;
const stepPaths = ["identify", "compatibility", "sourcing", "quotation"] as const;
type Step = 0 | 1 | 2 | 3;
type Candidates = ReturnType<typeof identifyCandidates>;

function recordNavigation(view: View, step: Step) {
  const path = view === "dashboard" ? "" : view === "job" ? "#repair/" + stepPaths[step] : "#" + view;
  if (path === window.location.hash) return;
  window.history.pushState(null, "", window.location.pathname + window.location.search + path);
}

export function Workspace({ accountMenu }: { accountMenu?: ReactNode }) {
  const { data, error } = useWorkspace();
  return <RepairWorkspace data={data} error={error} update={updateWorkspace} accountMenu={accountMenu} />;
}

type AccountControls = {
  banner: ReactNode; settings: ReactNode; canSave: boolean; label: string;
  base: (id: string) => number;
  assessed: (id: string) => boolean;
  save: (job: SavedJob, version: number, assessed: boolean) => void;
  saveDevice: (id: string) => void;
  deviceStatus: (id: string) => string;
  renderHistory: (open: (job: SavedJob) => void, start: () => void) => ReactNode;
};

export function RepairWorkspace({ data, error, update, account, accountMenu }: {
  data: WorkspaceData; error: string; update: typeof updateWorkspace; account?: AccountControls; accountMenu?: ReactNode;
}) {
  const baseRevision = useRef(0);
  const [view, setView] = useState<View>("dashboard");
  const [step, setStep] = useState<Step>(0);
  const [furthest, setFurthest] = useState<Step>(0);
  const [fitChecked, setFitChecked] = useState(false);
  const [draft, setDraft] = useState(() => newRepair());
  const [calculation, setCalculation] = useState<{
    quote: RepairDraft["quote"];
    quantity: RepairDraft["quantity"];
    currency: RepairDraft["currency"];
    result: ReturnType<typeof calculateQuote>;
  } | null>(null);
  const [jobId, setJobId] = useState("");
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  const [searchSeed, setSearchSeed] = useState({ value: "", revision: 0 });
  const [partSuggestions, setPartSuggestions] = useState<string[]>([]);
  const title = useRef<HTMLHeadingElement>(null);
  const stage = useRef<HTMLHeadingElement>(null);
  const activeTitle = view === "dashboard" ? "Repair workspace" : view === "job" ? "Repair job" :
    view === "history" ? "Repair history" : "Workspace settings";

  const visibleStep = Math.min(step, furthest) as Step;
  const workspaceLabel = account?.label ?? "Guest workspace";
  const deviceStatus = draft.modelId ? account?.deviceStatus(draft.modelId) : "";
  const restoreNavigation = useEffectEvent((fromHistory: boolean) => {
    const hash = window.location.hash;
    if (hash === "#main-content") return;
    if (hash === "#history" || hash === "#settings") setView(hash.slice(1) as View);
    else if (hash.startsWith("#repair/")) {
      const requested = Math.max(0, stepPaths.findIndex(value => "#repair/" + value === hash));
      const target = Math.min(requested, furthest) as Step;
      const restored = "#repair/" + stepPaths[target];
      if (hash !== restored) window.history.replaceState(null, "", restored);
      setView("job");
      setStep(target);
    } else setView("dashboard");
    setMessage("");
    setSaveError("");
    if (fromHistory) requestAnimationFrame(() => (hash.startsWith("#repair/") ? stage : title).current?.focus());
  });
  useEffect(() => {
    const initialNavigation = requestAnimationFrame(() => restoreNavigation(false));
    const onBackOrForward = () => restoreNavigation(true);
    window.addEventListener("hashchange", onBackOrForward);
    return () => {
      cancelAnimationFrame(initialNavigation);
      window.removeEventListener("hashchange", onBackOrForward);
    };
  }, []);

  function navigate(next: View, target = visibleStep) {
    setView(next); setMessage(""); setSaveError("");
    if (next === "job") setStep(target);
    recordNavigation(next, target);
    requestAnimationFrame(() => title.current?.focus());
  }

  function goToStep(next: Step) {
    setStep(next);
    setFurthest(previous => next > previous ? next : previous);
    setMessage(""); setSaveError("");
    recordNavigation("job", next);
    requestAnimationFrame(() => stage.current?.focus());
  }

  function startJob(modelId?: string, query = "", scan = false) {
    setJobId("");
    baseRevision.current = 0;
    setFitChecked(false);
    setPartSuggestions([]);
    setDraft({ ...newRepair(data.preferences.currency, data.preferences.category), modelId: modelId ?? "" });
    setSearchSeed(previous => ({ value: query, revision: previous.revision + 1 }));
    setFurthest(modelId ? 1 : 0);
    if (modelId) update(current => rememberDevice(current, modelId));
    navigate("job", modelId ? 1 : 0);
    if (scan) requestAnimationFrame(() => document.getElementById("label-image")?.focus());
  }

  function openModule(id: ModuleId) {
    if (id === "adapt") { navigate("history"); return; }
    if (id === "vision") { navigate("job", 0); return; }
    const target = id === "graph" ? 1 : id === "radar" ? 2 : 3;
    navigate("job", Math.min(furthest, target) as Step);
    if (furthest < target) setMessage(furthest === 0
      ? "Confirm a device to unlock this step."
      : target === 3 && furthest === 2 ? "Continue from the supplier enquiry to open the quotation." : "Check compatibility before opening this step.");
  }

  function confirmDevice(modelId: string, candidates?: Candidates) {
    setFitChecked(false);
    const matched = candidates?.partMatches.filter(({ part, method }) => (candidates.source === "ocr" || method === "exact") &&
      catalogue.assertions.some(assertion => assertion.partId === part.id &&
        catalogue.variants.some(variant => variant.id === assertion.variantId && variant.modelId === modelId))).map(item => item.part);
    const suggested = matched?.length === 1 ? matched[0] : undefined;
    const category = candidates?.category;
    const defaults = newRepair(data.preferences.currency, category ?? data.preferences.category);
    setPartSuggestions(candidates?.source === "ocr" ? matched?.map(part => part.id) ?? [] : []);
    setDraft({ ...defaults, modelId, componentId: suggested?.componentId ?? defaults.componentId,
      partId: candidates?.source === "typed" ? suggested?.id ?? "" : "" });
    // Return to a fresh fit check if the device is selected again.
    setFurthest(1);
    update(current => {
      const remembered = rememberDevice(current, modelId);
      if (account || !current.ranking?.enabled || !candidates) return remembered;
      const chosen = candidates.models.find(candidate => candidate.id === modelId);
      const peers = candidates.models.filter(candidate => candidate.strength === chosen?.strength).map(candidate => candidate.id);
      const ranking = learnCorrection(current.ranking, peers, modelId);
      return ranking === current.ranking ? remembered : { ...remembered, ranking };
    });
    goToStep(1);
  }

  function changeDraft(patch: Partial<RepairDraft>) {
    setDraft(previous => ({ ...previous, ...patch }));
  }

  function changeFit(patch: Partial<RepairDraft>) {
    setFitChecked(false);
    setDraft(previous => ({
      ...previous, ...patch,
      enquiry: "", offers: [], selectedOfferId: "", quote: newRepair(previous.currency).quote,
    }));
    setFurthest(1);
  }

  const quoteResult = calculation?.quote === draft.quote && calculation.quantity === draft.quantity &&
    calculation.currency === draft.currency ? calculation.result : null;

  function reopen(job: SavedJob) {
    const isCurrent = job.revision === catalogue.revisionId;
    setPartSuggestions([]);
    setJobId(job.id);
    baseRevision.current = account?.base(job.id) ?? 0;
    const assessed = Boolean(isCurrent && account?.assessed(job.id));
    setFitChecked(assessed);
    setDraft(isCurrent ? job.draft : { ...job.draft, enquiry: "", offers: [], selectedOfferId: "", quote: newRepair(job.draft.currency).quote });
    const stage = assessed ? 3 : 1;
    setFurthest(stage);
    navigate("job", stage);
    if (assessed) {
      try { setCalculation({ quote: job.draft.quote, quantity: job.draft.quantity, currency: job.draft.currency,
        result: calculateQuote(job.draft.quote, parseQuantity(job.draft.quantity), job.draft.currency) }); }
      catch { setCalculation(null); }
    }
    if (!isCurrent) setMessage("This job used an earlier catalogue. Recheck compatibility before sourcing.");
  }

  function save() {
    setMessage(""); setSaveError("");
    try {
      const id = jobId || crypto.randomUUID();
      const job = { id, savedAt: new Date().toISOString(), revision: catalogue.revisionId, draft };
      if (account) {
        account.save(job, baseRevision.current, fitChecked);
        baseRevision.current++;
        setJobId(id);
        return;
      }
      const persisted = update(current => saveRepair(current, job));
      setJobId(id);
      setMessage(persisted ? "Repair job saved on this device." : "Repair job saved for this session only.");
    } catch (issue) { setSaveError(errorMessage(issue)); }
  }

  return <div className="shell">
    <a className="skip-link" href="#main-content" onClick={event => {
      event.preventDefault();
      document.getElementById("main-content")?.focus();
    }}>Skip to content</a>
    <aside className="sidebar">
      <Brand sidebar={workspaceLabel} />
      <nav aria-label="Workspace navigation">
        {navigation.map(({ id, icon: Icon, label }) => <button key={id} type="button" onClick={() => navigate(id)}
          aria-current={view === id ? "page" : undefined}><Icon size={19} aria-hidden /><span>{label}</span></button>)}
      </nav>
      <div className="side-context"><span className="mode"><span aria-hidden />Synthetic catalogue</span>
        <p>Training records only</p></div>
      <div className="sidebar-foot"><HardDrive size={17} aria-hidden /><div><strong>{account ? "Account workspace" : "Local workspace"}</strong>
        <small>{account ? "Private records" : "History " + (data.preferences.remember ? "enabled" : "off")}</small></div></div>
    </aside>
    <div className="app-body">
      <header className="topbar"><span className="breadcrumb">{workspaceLabel} <small aria-hidden>›</small> <strong>{navigation.find(item => item.id === view)?.label}</strong></span>
        <div className="actions top-actions"><Link href="/about" prefetch={false}>Product site</Link>
          {accountMenu || <Link href="/auth/sign-in" prefetch={false}>Sign in</Link>}<AppearanceToggle /></div></header>
      <main id="main-content" tabIndex={-1} className={"content " + (view === "dashboard" ? "overview" : "")}>
        {view !== "dashboard" && <div className="heading">
          <div><h1 ref={title} tabIndex={-1}>{activeTitle}</h1>
            <p>{view === "job" ? "Identify, verify and source the part, then prepare a repair quotation." :
              account ? "Manage records owned by your account." : view === "history" ? "Review jobs saved on this device." :
              "Choose your defaults and control what stays on this device."}</p></div>
          <span className="mode"><span aria-hidden />Synthetic catalogue</span>
        </div>}
        {account?.banner}
        {error && <Feedback error>{error}</Feedback>}
        {message && <Feedback>{message}</Feedback>}
        {saveError && <Feedback error>{saveError}</Feedback>}
        {view === "dashboard" && <Dashboard account={Boolean(account)} data={data} onStart={startJob} onOpen={reopen} onModule={openModule} heading={title}
          onHistory={() => navigate("history")} />}
        {view === "history" && (account ? <AccountHistoryContent render={account.renderHistory} open={reopen} start={() => startJob()} /> : <History data={data} onOpen={reopen} onStart={() => startJob()} />)}
        {view === "settings" && account?.settings}
        {view === "settings" && !account && <><p><a className="button secondary" href="/account/workspace">Open account workspace</a></p><PreferencesPanel key={JSON.stringify(data.preferences)} preferences={data.preferences}
          hasHistory={data.jobs.length > 0 || data.recent.length > 0 || Object.keys(data.manufacturerCounts).length > 0}
          onClear={() => {
            const cleared = deleteWorkspace();
            const appearanceCleared = setAppearance("system");
            if (cleared && appearanceCleared) setMessage("All local workspace data was cleared.");
            window.history.replaceState(null, "", window.location.pathname + window.location.search);
            setDraft(newRepair()); setJobId(""); setStep(0); setFurthest(0); setFitChecked(false); setPartSuggestions([]);
            setCalculation(null);
            setSearchSeed(previous => ({ value: "", revision: previous.revision + 1 }));
          }}
          onAppearance={persisted => setMessage(persisted ? "Appearance preference saved." : "Appearance changed for this session. Browser storage is unavailable.")}
          onSave={preferences => {
            const persisted = update(current => preferences.remember
              ? { ...current, preferences }
              : { ...current, preferences, jobs: [], recent: [], manufacturerCounts: {} });
            setMessage(persisted ? "Preferences saved." : "Preferences updated for this session.");
          }} />
          <RankingPanel key={JSON.stringify(data.ranking ?? defaultRanking)} ranking={data.ranking ?? defaultRanking}
            onSave={ranking => {
              const persisted = update(current => ({ ...current, ranking: ranking.enabled ? ranking : undefined }));
              setMessage(persisted ? "Ranking preferences saved." : "Ranking preferences updated for this session.");
            }} /></>}
        {view === "job" && <>
          <nav aria-label="Repair progress" className="step-nav">
            {steps.map((label, index) => <button key={label} type="button" className="step-button"
              aria-label={String(index + 1) + " " + label}
              aria-current={visibleStep === index ? "step" : undefined} disabled={index > furthest}
              onClick={() => goToStep(index as Step)}><span aria-hidden>{index < visibleStep ? <Check size={14} /> : index + 1}</span>{" "}{label}</button>)}
          </nav>
          <div className="section-heading">
            <h2 id="repair-stage-heading" ref={stage} tabIndex={-1}>{steps[visibleStep]}</h2>
            {draft.modelId && visibleStep > 0 && <span className="subtle-chip">{describeModel(draft.modelId)}</span>}
          </div>
          {account && draft.modelId && <section className="account-save" aria-label="Save to your account">
            <div className="actions">
              <button type="button" className={visibleStep === 3 ? "button secondary" : "button primary"}
                disabled={!account.canSave || Boolean(deviceStatus)} onClick={() => {
                  setSaveError("");
                  try { account.saveDevice(draft.modelId); } catch (issue) { setSaveError(errorMessage(issue)); }
                }}>Save device to account</button>
              <button type="button" className={visibleStep === 3 ? "button primary" : "button secondary"}
                disabled={!account.canSave} onClick={save}>Save repair to account</button>
              <button type="button" className="button quiet" onClick={() => navigate("history")}>View saved devices in History</button>
            </div>
            <p className="hint" aria-live="polite">{deviceStatus || "Saved devices appear in History on your account."}</p>
          </section>}
          {visibleStep === 0 && <Identification key={searchSeed.revision} initialQuery={searchSeed.value} onConfirm={confirmDevice}
            ranking={account ? undefined : data.ranking} />}
          {visibleStep === 1 && <RepairStage stage={fitStage} label="compatibility" stageProps={{
            draft, suggestedPartIds: partSuggestions, change: changeFit, checked: fitChecked, onCheck: () => setFitChecked(true), onNext: () => goToStep(2),
          }} />}
          {visibleStep === 2 && <RepairStage stage={sourcingStage} label="supplier enquiries" stageProps={{
            draft, change: changeDraft, onNext: () => goToStep(3),
          }} />}
          {visibleStep === 3 && <RepairStage stage={quoteStage} label="the quotation" stageProps={{
            draft, change: changeDraft, onSave: account ? undefined : save, canSave: data.preferences.remember, result: quoteResult,
            onCalculate: result => setCalculation({ quote: draft.quote, quantity: draft.quantity, currency: draft.currency, result }),
          }} />}
        </>}
      </main>
    </div>
  </div>;
}

function AccountHistoryContent({ render, open, start }: {
  render: AccountControls["renderHistory"]; open: (job: SavedJob) => void; start: () => void;
}) {
  return render(open, start);
}

function Dashboard({ account, data, onStart, onOpen, onModule, heading, onHistory }: {
  data: WorkspaceData;
  account: boolean;
  onStart: (modelId?: string, query?: string, scan?: boolean) => void;
  onOpen: (job: SavedJob) => void;
  onModule: (module: ModuleId) => void;
  heading: { current: HTMLHeadingElement | null };
  onHistory: () => void;
}) {
  const frequent = catalogue.manufacturers.filter(item => (data.manufacturerCounts[item.id] ?? 0) > 0)
    .sort((first, second) => (data.manufacturerCounts[second.id] ?? 0) - (data.manufacturerCounts[first.id] ?? 0));
  return <>
    <section className="overview-hero">
      <div className="hero-copy">
        <p className="eyebrow">Identify. Verify. Source. Repair.</p>
        <h1 ref={heading} tabIndex={-1}>Repair <span>workspace</span></h1>
        <p>Identify devices and parts, verify compatibility, draft enquiries and price repairs in one workspace.</p>
        <span className="mode mobile-context"><span aria-hidden />Synthetic catalogue</span>
      </div>
      {/* A compressed SVG keeps the decorative illustration independent of the search controls. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="hero-circuit" src="/brand/circuit-workflow.svg" alt="" width={520} height={280} loading="lazy" decoding="async" fetchPriority="low" />
      <DashboardSearch onStart={onStart} />
      <div className="examples"><span>Try:</span>{["Arcfield A14", "AX-T14-201", "Touchpad for Arcfield A14"].map(value =>
        <button className="example" type="button" key={value} onClick={() => onStart(undefined, value)}>
          <Search size={14} aria-hidden />{value}</button>)}</div>
    </section>
    <ModuleCards onOpen={onModule} />
    <div className="overview-board">
      <Panel title="Recent devices" icon={Laptop} description={account ? "Models saved to this account." : "Devices confirmed on this browser."}>
        {data.recent.length ? <ul className="item-list">{data.recent.map(id => <li key={id}>
          <strong>{describeModel(id)}</strong><button className="button secondary" onClick={() => onStart(id)}>Use device</button>
        </li>)}</ul> : <Empty>No recent devices yet.</Empty>}
      </Panel>
      <Panel title="Saved repairs" icon={Bookmark} description="Pick up a previously saved repair.">
        <JobList jobs={data.jobs.slice(0, 3)} onOpen={onOpen} />
        <button className="button quiet" onClick={onHistory}>View history <ArrowRight size={16} aria-hidden /></button>
      </Panel>
      {!account && <Panel title="Activity" icon={Activity} description="Local workspace totals.">
        {data.preferences.remember ? <dl className="activity-stats">
          <div><dt>Confirmations</dt><dd>{Object.values(data.manufacturerCounts).reduce((sum, count) => sum + count, 0)}</dd></div>
          <div><dt>Saved jobs</dt><dd>{data.jobs.length}</dd></div>
          {frequent[0] && <div><dt>Most selected</dt><dd>{frequent[0].name}</dd></div>}
        </dl> : <Empty>Activity appears after you turn on local history.</Empty>}
      </Panel>}
    </div>
  </>;
}

function DashboardSearch({ onStart }: { onStart: (modelId?: string, query?: string, scan?: boolean) => void }) {
  const canSearch = useSyncExternalStore(hydrationSubscription, () => true, () => false);
  return <div className="hero-actions">
    <form className="search-bar" aria-busy={!canSearch} onSubmit={event => {
      event.preventDefault();
      const value = new FormData(event.currentTarget).get("lookup");
      if (typeof value === "string" && value.trim()) onStart(undefined, value.trim());
    }}>
      <Search size={21} aria-hidden />
      <label className="sr-only" htmlFor="overview-lookup">Search the repair catalogue</label>
      <input id="overview-lookup" name="lookup" placeholder="Model or part ID" required
        autoComplete="off" spellCheck={false} maxLength={320} />
      <button className="icon-button tip" type="button" aria-label="Scan a device label" data-tooltip="Scan a label"
        disabled={!canSearch} onClick={() => onStart(undefined, "", true)}><Camera size={20} aria-hidden /></button>
      <button className="button primary search-submit" type="submit" aria-label="Search" disabled={!canSearch}><ArrowRight size={22} aria-hidden /></button>
    </form>
    <button className="button primary new-job" disabled={!canSearch} onClick={() => onStart()}><Plus size={20} aria-hidden />New repair job</button>
  </div>;
}

function History({ data, onOpen, onStart }: { data: WorkspaceData; onOpen: (job: SavedJob) => void; onStart: () => void }) {
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [deleted, setDeleted] = useState<SavedJob | null>(null);
  const filtered = data.jobs.filter(job => {
    const part = catalogue.parts.find(item => item.id === job.draft.partId);
    const category = catalogue.components.find(item => item.id === job.draft.componentId);
    return [describeModel(job.draft.modelId), part?.partNumber, category?.name].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  });
  return <div className="grid history-layout">
  <Panel title="Saved on this device" icon={Bookmark} description={data.preferences.remember ?
    "Only saved jobs appear here. A catalogue revision change requires a new fit check." :
    "Local history is off. Enable it in Settings before saving jobs."}>
    {data.jobs.length > 0 && <label className="history-search">Search saved repairs
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Device, component or part number…" />
    </label>}
    {!filtered.length && data.jobs.length ? <Empty>No saved repairs match this search.</Empty> : <JobList jobs={filtered} onOpen={onOpen} onDelete={id => {
      setDeleted(data.jobs.find(job => job.id === id) ?? null);
      const persisted = updateWorkspace(current => ({ ...current, jobs: current.jobs.filter(job => job.id !== id) }));
      setNotice(persisted ? "Saved job deleted." : "Job cleared in this session only.");
    }} />}
    {!data.jobs.length && <button className="button secondary" onClick={onStart}>Start a repair</button>}
    {notice && <Feedback>{notice} {deleted && data.preferences.remember && <button className="button quiet" onClick={() => {
      const persisted = updateWorkspace(current => saveRepair(current, deleted));
      setDeleted(null); setNotice(persisted ? "Saved job restored." : "Job restored for this session only.");
    }}>Undo</button>}</Feedback>}
  </Panel>
  <Panel title="Recent devices" icon={Laptop} description="Confirmed models from this browser.">
    {data.recent.length ? <ul className="item-list">{data.recent.map(id => <li key={id}>{describeModel(id)}</li>)}</ul>
      : <Empty>No recent devices yet.</Empty>}
    <button className="button secondary" onClick={onStart}>Identify a device</button>
  </Panel>
  </div>;
}

function JobList({ jobs, onOpen, onDelete }: {
  jobs: SavedJob[]; onOpen: (job: SavedJob) => void; onDelete?: (id: string) => void;
}) {
  if (!jobs.length) return <Empty>There are no saved repairs.</Empty>;
  return <ul className="item-list">{jobs.map(job => <li key={job.id}>
    <span><strong>{describeModel(job.draft.modelId)}</strong><small>{catalogue.components.find(item =>
      item.id === job.draft.componentId)?.name ?? "Unknown component"} · {formatJobDate(job.savedAt)}</small>
      <small>{jobSummary(job)} · {job.revision}</small></span>
    <div className="actions"><button className="button secondary" onClick={() => onOpen(job)}>Open job</button>
      {onDelete && <button className="button quiet" onClick={() => onDelete(job.id)}>Delete job</button>}</div>
  </li>)}</ul>;
}

function formatJobDate(savedAt: string) {
  dateLabel ??= new Intl.DateTimeFormat("en-UG", { dateStyle: "medium", timeZone: "Africa/Kampala" });
  return dateLabel.format(new Date(savedAt));
}

function jobSummary(job: SavedJob): string {
  try {
    const total = calculateQuote(job.draft.quote, parseQuantity(job.draft.quantity), job.draft.currency);
    return formatMoney(total.revenue, job.draft.currency) + " estimated quote";
  } catch {
    return "Estimate not completed";
  }
}

function RankingPanel({ ranking, onSave }: { ranking: RankingPreferences; onSave: (value: RankingPreferences) => void }) {
  const [form, setForm] = useState(ranking);
  return <Panel title="PartAdapt suggestions" description="Use confirmed corrections and a preferred manufacturer to break ties in this browser.">
    <form className="stack" onSubmit={event => { event.preventDefault(); onSave(form); }}>
      <label className="check"><input type="checkbox" checked={form.enabled} onChange={event => {
        setForm(event.target.checked ? { ...form, enabled: true } : defaultRanking);
      }} />Personalize candidate ranking on this device</label>
      <label>Preferred manufacturer<select value={form.preferredManufacturerId} disabled={!form.enabled}
        onChange={event => setForm({ ...form, preferredManufacturerId: event.target.value })}>
        <option value="">No preference</option>
        {catalogue.manufacturers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <p className="hint">Only catalogue IDs are saved. Images and search text are excluded. Turning personalization off clears its preferences and corrections.</p>
      <div className="actions">
        <button className="button primary">Save ranking preferences</button>
        <button type="button" className="button secondary" disabled={!ranking.enabled}
          onClick={() => { const cleared = { ...defaultRanking, enabled: true }; setForm(cleared); onSave(cleared); }}>Reset ranking</button>
      </div>
    </form>
  </Panel>;
}

function PreferencesPanel({ preferences, hasHistory, onSave, onClear, onAppearance }: {
  preferences: Preferences; hasHistory: boolean; onSave: (preferences: Preferences) => void; onClear: () => void;
  onAppearance: (persisted: boolean) => void;
}) {
  const [form, setForm] = useState(preferences);
  const dialog = useRef<HTMLDialogElement>(null);
  const historyDialog = useRef<HTMLDialogElement>(null);
  return <div className="grid two">
    <Panel title="Appearance" icon={Settings} description="Choose a theme or follow this device’s system setting.">
      <AppearancePicker onSave={onAppearance} />
    </Panel>
    <Panel title="Repair defaults" description="These preferences apply to new jobs. Existing amounts keep their original currency.">
      <form className="stack" onSubmit={event => {
        event.preventDefault();
        if (preferences.remember && !form.remember && hasHistory) historyDialog.current?.showModal();
        else onSave(form);
      }}>
        <label>Preferred currency<select value={form.currency} onChange={event => {
          if (isCurrency(event.target.value)) setForm({ ...form, currency: event.target.value });
        }}>{Object.keys(currencies).map(code => <option key={code}>{code}</option>)}</select></label>
        <label>Preferred component category<select value={form.category}
          onChange={event => setForm({ ...form, category: event.target.value === "touchpad" ? "touchpad" : "keyboard" })}>
          <option value="keyboard">Keyboard</option><option value="touchpad">Touchpad</option>
        </select></label>
        <label className="check"><input type="checkbox" checked={form.remember}
          onChange={event => setForm({ ...form, remember: event.target.checked })} />Remember repair history on this device</label>
        <p className="hint">Turning history off and saving deletes local jobs and activity. Label images are never saved.</p>
        <button className="button primary">Save preferences</button>
      </form>
      <dialog className="system-dialog" ref={historyDialog} aria-labelledby="history-off-title" onCancel={() => {
        setForm(previous => ({ ...previous, remember: true }));
      }}>
        <div className="stack">
          <h2 id="history-off-title">Turn off local history?</h2>
          <p>This deletes saved repair jobs, recent devices and activity on this browser.</p>
          <div className="actions">
            <button autoFocus className="button secondary" onClick={() => {
              setForm(previous => ({ ...previous, remember: true }));
              historyDialog.current?.close();
            }}>Cancel</button>
            <button className="button danger" onClick={() => {
              historyDialog.current?.close();
              onSave(form);
            }}>Turn off and delete history</button>
          </div>
        </div>
      </dialog>
    </Panel>
    <Panel title="Local data" description="Your saved jobs and preferences belong to this browser. Anyone using this browser profile can see them.">
      <p className="hint privacy-note">OCR images stay in memory. The workspace does not require an account or store scans.</p>
      <button className="button secondary" onClick={() => dialog.current?.showModal()}>Clear all local data</button>
      <dialog className="system-dialog" ref={dialog} aria-labelledby="clear-local-title">
        <div className="stack"><h2 id="clear-local-title">Clear local data?</h2>
          <p>Delete the active draft, saved repairs, search history and preferences from this browser.</p>
          <div className="actions">
            <button autoFocus className="button secondary" onClick={() => dialog.current?.close()}>Cancel</button>
            <button className="button danger" onClick={() => {
              dialog.current?.close(); onClear(); setForm({ currency: "UGX", category: "keyboard", remember: false });
            }}>Delete local data</button>
          </div>
        </div>
      </dialog>
    </Panel>
    <Panel title="Application" description="PartLink AI technician workspace">
      <p className="hint">Catalogue {catalogue.revisionId} · Synthetic training records.</p>
      <p className="hint">Keep this page open during an outage. Search and stages already opened can continue. Reconnect to load the app, unopened stages and the label reader.</p>
      <a className="button quiet" href="/about">About PartLink <ArrowRight size={16} aria-hidden /></a>
    </Panel>
  </div>;
}
