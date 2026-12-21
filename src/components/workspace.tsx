"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Bookmark, Camera, Check, Clock3, Compass, Laptop, LayoutGrid, Plus, Radar, Search, Settings, Store, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { modelLabel, type WorkspaceCatalogue } from "../catalogue/workspace-catalogue";
import { WorkspaceCatalogueContext, useWorkspaceCatalogue } from "./workspace-catalogue";
import { newRepair } from "../workflow/repair-draft.ts";
import type { RepairDraft } from "../workflow/repair-draft.ts";
import type { identifyCandidates } from "../workflow/identification.ts";
import { defaultRanking, familiarRepair, learnCorrection, preferredConditions, rememberFeedback } from "../workflow/part-adapt.ts";
import type { Feedback as AdaptFeedback, RankingPreferences } from "../workflow/part-adapt.ts";
import { calculateQuote, currencies, formatMoney, isCurrency, parseMoney, parseQuantity } from "../workflow/quotation.ts";
import { rememberDevice, saveRepair } from "../workflow/storage.ts";
import type { Preferences, SavedJob, Workspace as WorkspaceData } from "../workflow/storage.ts";
import { Identification } from "./identification";
import { Empty, Feedback, Panel, errorMessage } from "./ui";
import { deleteWorkspace, updateWorkspace, useWorkspace } from "./use-workspace";
import { AppearancePicker, AppearanceToggle, setAppearance } from "./appearance";
import { Brand } from "./brand";
import { WorkspaceCommands } from "./workspace-commands";
import { ModuleCards } from "./module-cards";
import type { ModuleId } from "./module-cards";
import { loadRepairStage, RepairStage } from "./repair-stage";
import { sourcingDraftLink } from "../workflow/sourcing-link.ts";
import { updateAccountRanking, useAccountRanking } from "./use-part-adapt";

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
const steps = ["Identify your device", "Find the right replacement", "Compare your options", "Review and save your repair"] as const;
const stepHelp = [
  "Search by model or part number, describe the problem, or scan the device label.",
  "Choose a part and check what the compatibility evidence says about your device.",
  "Record a supplier reply, write a message, or continue with your own estimate.",
  "Review your costs and save the repair so you can return to it in History.",
] as const;
const stepPaths = ["identify", "compatibility", "sourcing", "quotation"] as const;
const assistantPrompts = ["Help me identify a device or read its label.", "Help me understand what evidence is needed to check fit.",
  "Help me compare supplier offers for a replacement component.", "Help me prepare a repair estimate."] as const;
type Step = 0 | 1 | 2 | 3;
type Candidates = ReturnType<typeof identifyCandidates>;

function recordNavigation(view: View, step: Step) {
  const path = view === "dashboard" ? "" : view === "job" ? "#repair/" + stepPaths[step] : "#" + view;
  if (path === window.location.hash) return;
  window.history.pushState(null, "", window.location.pathname + window.location.search + path);
  window.dispatchEvent(new Event("partlink-workspace-navigation"));
}

function focusLabelUpload() {
  const input = document.getElementById("label-image");
  const disclosure = input?.closest("details");
  if (disclosure) disclosure.open = true;
  input?.focus();
}

export function Workspace({ accountMenu, catalogueContext }: { accountMenu?: ReactNode; catalogueContext: WorkspaceCatalogue }) {
  const { data, error } = useWorkspace();
  return <WorkspaceCatalogueContext.Provider value={catalogueContext}>
    <RepairWorkspace data={data} error={error} update={updateWorkspace} accountMenu={accountMenu} />
  </WorkspaceCatalogueContext.Provider>;
}

type AccountControls = {
  owner: string;
  canSource: boolean;
  canSupply: boolean;
  banner: ReactNode; settings: ReactNode; canSave: boolean; label: string;
  experience: "Consumer" | "Technician" | "Supplier" | null;
  base: (id: string) => number;
  assessed: (id: string) => boolean;
  save: (job: SavedJob, version: number, assessed: boolean) => void;
  saveDevice: (id: string) => void;
  deviceStatus: (id: string) => string;
  repairStatus: (id: string) => string;
  renderHistory: (open: (job: SavedJob) => void, start: () => void) => ReactNode;
};

export function RepairWorkspace({ data: savedData, error, update, account, accountMenu, initialRepair }: {
  data: WorkspaceData; error: string; update: typeof updateWorkspace; account?: AccountControls; accountMenu?: ReactNode;
  initialRepair?: RepairDraft | undefined;
}) {
  const { catalogue, status } = useWorkspaceCatalogue();
  const fixture = status === "fixture";
  const data = fixture ? savedData : {
    ...savedData,
    recent: savedData.recent.filter(id => catalogue.models.some(model => model.id === id)),
    jobs: savedData.jobs.filter(job => !job.revision.startsWith("demo") && !job.revision.startsWith("synthetic") &&
      !job.draft.offers.some(offer => offer.simulated)),
  };
  const baseRevision = useRef(0);
  const [view, setView] = useState<View>(initialRepair ? "job" : "dashboard");
  const [step, setStep] = useState<Step>(initialRepair ? 2 : 0);
  const [furthest, setFurthest] = useState<Step>(initialRepair ? 2 : 0);
  const [fitChecked, setFitChecked] = useState(Boolean(initialRepair));
  const [draft, setDraft] = useState(() => initialRepair ?? newRepair());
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
  const accountRanking = useAccountRanking(account?.owner);
  const ranking = account ? accountRanking : data.ranking ?? defaultRanking;
  const title = useRef<HTMLHeadingElement>(null);
  const stage = useRef<HTMLHeadingElement>(null);
  const activeTitle = view === "history" ? "Repair history" : "Workspace settings";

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
    requestAnimationFrame(() => (next === "job" ? stage : title).current?.focus());
  }

  function goToStep(next: Step) {
    setStep(next);
    setFurthest(previous => next > previous ? next : previous);
    setMessage(""); setSaveError("");
    recordNavigation("job", next);
    requestAnimationFrame(() => stage.current?.focus());
  }

  function startJob(modelId?: string, query = "", scan = false, componentId?: string) {
    setJobId("");
    baseRevision.current = 0;
    setFitChecked(false);
    setPartSuggestions([]);
    setDraft({ ...newRepair(data.preferences.currency, data.preferences.category), modelId: modelId ?? "", ...(componentId ? { componentId } : {}) });
    setSearchSeed(previous => ({ value: query, revision: previous.revision + 1 }));
    setFurthest(modelId ? 1 : 0);
    if (modelId) update(current => rememberDevice(current, modelId));
    navigate("job", modelId ? 1 : 0);
    if (scan) requestAnimationFrame(focusLabelUpload);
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
    update(current => rememberDevice(current, modelId));
    if (ranking.enabled) changeRanking(current => {
      const chosen = candidates?.models.find(candidate => candidate.id === modelId);
      const peers = candidates?.models.filter(candidate => candidate.strength === chosen?.strength).map(candidate => candidate.id) ?? [];
      return rememberFeedback(learnCorrection(current, peers, modelId), { kind: "device", id: modelId });
    });
    goToStep(1);
  }

  function changeRanking(apply: (current: RankingPreferences) => RankingPreferences) {
    return account ? updateAccountRanking(account.owner, apply) :
      update(current => ({ ...current, ranking: apply(current.ranking ?? defaultRanking) }));
  }

  function recordFeedback(event: AdaptFeedback) {
    if (!ranking.enabled) return;
    const saved = changeRanking(current => rememberFeedback(current, event));
    if (event.kind !== "question") setMessage(saved ? "PartAdapt feedback saved on this browser." : "PartAdapt feedback could not be saved.");
  }

  function changeDraft(patch: Partial<RepairDraft>) {
    setDraft(previous => ({ ...previous, ...patch }));
  }

  function changeFit(patch: Partial<RepairDraft>, reassess = false) {
    setFitChecked(reassess);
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

  const commands = <WorkspaceCommands commands={[
          { label: "Overview", keywords: "home dashboard", run: () => navigate("dashboard") },
          { label: "Resume current repair", keywords: "job stages", run: () => navigate("job") },
          { label: "Scan a device label", keywords: "camera OCR identify", run: () => {
            navigate("job", 0);
            requestAnimationFrame(focusLabelUpload);
          } },
          { label: "Assistant", keywords: "guidance help", href: "/assistant" },
          { label: "Marketplace", keywords: "parts supplier published stock", href: "/supplier-offers" },
          { label: "History", keywords: "saved devices repairs drafts", run: () => navigate("history") },
          { label: "Settings", keywords: "appearance privacy", run: () => navigate("settings") },
          ...(account ? [{ label: "Private catalogue", keywords: "parts imports", href: "/account/catalogue" }] : []),
          ...(account?.canSource ? [{ label: "Supplier sourcing", keywords: "requests offers", href: "/account/sourcing" }] :
            account?.canSupply ? [{ label: "Supplier inbox", keywords: "requests offers", href: "/account/sourcing" }] : []),
        ]} />;

  return <div className="shell">
    <a className="skip-link" href="#main-content" onClick={event => {
      event.preventDefault();
      document.getElementById("main-content")?.focus();
    }}>Skip to content</a>
    <aside className="sidebar">
      <Brand sidebar />
      <nav aria-label="Workspace navigation">
        {navigation.map(({ id, icon: Icon, label }) => <div className="workspace-nav-row" key={id}>
          <button type="button" onClick={() => navigate(id)}
            aria-current={view === id ? "page" : undefined}><Icon size={19} aria-hidden />
            <span>{label}</span></button>
          {id === "dashboard" && <Link href="/assistant" prefetch={false}><Compass size={19} aria-hidden /> <span>PartLink AI</span></Link>}
          {id === "job" && (account?.canSource || account?.canSupply) &&
            <Link href="/account/sourcing" prefetch={false}><Radar size={19} aria-hidden /> <span>{account.canSource ? "Sourcing" : "Inbox"}</span></Link>}
        </div>)}
        <Link href="/supplier-offers" prefetch={false}><Store size={19} aria-hidden /> <span>Marketplace</span></Link>
        {account && <>
          <Link href="/account/quotations" prefetch={false}>Quotations</Link>
          <Link href="/account/orders" prefetch={false}>Orders</Link>
          {account.canSupply && <Link href="/account/supplier/inventory" prefetch={false}>Supplier inventory</Link>}
        </>}
      </nav>
      <p className="sidebar-foot">Identify. Verify. Source. Repair.</p>
    </aside>
    <div className="app-body">
      <header className="topbar"><span className="breadcrumb">{workspaceLabel} <small aria-hidden>›</small> <strong>{navigation.find(item => item.id === view)?.label}</strong></span>
        <div className="actions top-actions">{!account && commands}{!account && <Link href="/about" prefetch={false}>Product site</Link>}
          {accountMenu || <Link href="/auth/sign-in" prefetch={false}>Sign in</Link>}<AppearanceToggle /></div></header>
      <main id="main-content" tabIndex={-1} className={"content " + (view === "dashboard" ? "overview" : view === "job" ? "workstation-content" : "")}>
        {view !== "dashboard" && view !== "job" && <div className="heading">
          <div><h1 ref={title} tabIndex={-1}>{activeTitle}</h1>
            <p>{view === "history" ? (account ? "Find the devices and repairs saved to your account." : "Find repairs and devices saved on this browser.") :
              "Manage your preferences, appearance and saved data."}</p></div>
        </div>}
        {account && <div className="repair-shortcuts actions">
          {commands}
          <Link href="/account/catalogue" prefetch={false}>Private catalogue</Link>
          {(account.canSource || account.canSupply) && <Link href="/account/sourcing" prefetch={false}>{account.canSource ? "Sourcing requests" : "Supplier inbox"}</Link>}
        </div>}
        {account?.banner}
        {error && <Feedback error>{error}</Feedback>}
        {message && !(view === "job" && visibleStep === 3) && <Feedback>{message}</Feedback>}
        {saveError && <Feedback error>{saveError}</Feedback>}
        {view === "dashboard" && <Dashboard account={Boolean(account)} canSupply={Boolean(account?.canSupply)} data={data} ranking={ranking} onStart={startJob} onOpen={reopen} onModule={openModule} heading={title}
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
          </>}
        {view === "settings" && <RankingPanel key={JSON.stringify(ranking)} ranking={ranking} account={Boolean(account)}
            onSave={ranking => {
              const persisted = changeRanking(() => ranking);
              setMessage(persisted ? "Ranking preferences saved." : "Ranking preferences could not be saved.");
            }} />}
        {view === "job" && <>
          <nav aria-label="Repair progress" className="step-nav">
            {steps.map((label, index) => <button key={label} type="button" className="step-button"
              aria-label={String(index + 1) + " " + label}
              aria-current={visibleStep === index ? "step" : undefined} disabled={index > furthest}
              onClick={() => goToStep(index as Step)}><span aria-hidden>{index < visibleStep ? <Check size={14} /> : index + 1}</span>{" "}{label}</button>)}
          </nav>
          <div className="section-heading repair-heading">
            <div><h1 id="repair-stage-heading" ref={stage} tabIndex={-1}>{steps[visibleStep]}</h1>
              <p>{stepHelp[visibleStep]}</p></div>
            <div className="actions workstation-context">
              {jobId && <span className="subtle-chip" translate="no">Repair {jobId.slice(0, 8)}</span>}
              {draft.modelId && visibleStep > 1 && <span className="subtle-chip">{modelLabel(catalogue, draft.modelId)}</span>}
              <Link className="button quiet" href="/assistant" prefetch={false} onNavigate={() => {
                try { sessionStorage.setItem("partlink.assistant.draft", assistantPrompts[visibleStep]); }
                catch { /* The assistant remains available without browser storage. */ }
              }}><Compass size={16} aria-hidden />Get help with this step</Link>
            </div>
          </div>
          {visibleStep === 0 && <Identification key={searchSeed.revision} initialQuery={searchSeed.value} onConfirm={confirmDevice}
            ranking={ranking} privateOwner={account?.owner} recent={data.recent} />}
          {visibleStep === 1 && <RepairStage stage={fitStage} label="compatibility" stageProps={{
            draft, suggestedPartIds: partSuggestions, change: changeFit, checked: fitChecked, ranking, onFeedback: recordFeedback,
            onCheck: () => setFitChecked(true), onNext: () => goToStep(2),
          }} />}
          {visibleStep === 2 && <RepairStage stage={sourcingStage} label="supplier enquiries" stageProps={{
            draft, change: changeDraft, ranking, onNext: () => goToStep(3),
          }} />}
          {visibleStep === 3 && <RepairStage stage={quoteStage} label="the quotation" stageProps={{
            draft, change: changeDraft, ...(!account || fixture ? { onSave: save } : {}), canSave: account ? fixture && account.canSave : data.preferences.remember, result: quoteResult,
            saveLabel: account ? "Save repair to account" : "Save repair job", account: Boolean(account),
            saveStatus: account && jobId ? account.repairStatus(jobId) : message.startsWith("PartAdapt") ? "" : message,
            ranking, feedbackStatus: message.startsWith("PartAdapt") ? message : undefined,
            onComplete: ranking.enabled && fitChecked ? () => recordFeedback({ kind: "completed", id: draft.partId, model: draft.modelId }) : undefined,
            onSettings: () => navigate("settings"), onHistory: () => navigate("history"),
            onCalculate: result => setCalculation({ quote: draft.quote, quantity: draft.quantity, currency: draft.currency, result }),
          }} />}
          {account && fixture && draft.modelId && (visibleStep === 1 || visibleStep === 2) && <div className="repair-save-options">
            {account.canSource && <Link className="button secondary" prefetch={false} href={sourcingDraftLink(draft)}>Create supplier request</Link>}
            {visibleStep === 1 && <section className="account-save" aria-label="Save this device">
              <div className="actions">
                <button type="button" className="button secondary" disabled={!account.canSave || Boolean(deviceStatus)} onClick={() => {
                  setSaveError("");
                  try { account.saveDevice(draft.modelId); } catch (issue) { setSaveError(errorMessage(issue)); }
                }}>Save device to account</button>
                {deviceStatus && <button type="button" className="button quiet" onClick={() => navigate("history")}>View saved devices in History</button>}
              </div>
              <p className="hint" aria-live="polite">{deviceStatus || "Keep this device in History for future repairs."}</p>
            </section>}
            <details className="disclosure">
              <summary>Save and finish later</summary>
              <button type="button" className="button secondary" disabled={!account.canSave} onClick={save}>Save repair to account</button>
              {jobId && <p role="status">{account.repairStatus(jobId)}</p>}
            </details>
          </div>}
          {account && !fixture && visibleStep === 3 && <p className="hint">Print the estimate to keep a copy. Workspace estimates cannot be saved to your account yet.</p>}
          {account && !fixture && (visibleStep === 1 || visibleStep === 2) && account.canSource &&
            <Link className="button secondary" prefetch={false} href="/account/sourcing?new=1">Create supplier request</Link>}
          {!account && draft.modelId && (visibleStep === 1 || visibleStep === 2) && <details className="disclosure">
            <summary>Save and finish later</summary>
            {data.preferences.remember ? <div className="actions">
              <button type="button" className="button secondary" onClick={save}>Save draft on this device</button>
              {jobId && <button type="button" className="button quiet" onClick={() => navigate("history")}>Open History</button>}
            </div> : <div className="stack">
              <p className="hint">Turn on local history if you want to keep this draft in this browser.</p>
              <button type="button" className="button quiet" onClick={() => navigate("settings")}>Open storage settings</button>
            </div>}
          </details>}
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

function Dashboard({ account, canSupply, data, ranking, onStart, onOpen, onModule, heading, onHistory }: {
  data: WorkspaceData;
  account: boolean;
  canSupply: boolean;
  ranking: RankingPreferences;
  onStart: (modelId?: string, query?: string, scan?: boolean, componentId?: string) => void;
  onOpen: (job: SavedJob) => void;
  onModule: (module: ModuleId) => void;
  heading: { current: HTMLHeadingElement | null };
  onHistory: () => void;
}) {
  const { catalogue, status } = useWorkspaceCatalogue();
  const [showTools, setShowTools] = useState(false);
  const restoreTools = useCallback((details: HTMLDetailsElement | null) => {
    if (details?.open) setShowTools(true);
  }, []);
  const frequent = showTools && !account ? catalogue.manufacturers.filter(item => (data.manufacturerCounts[item.id] ?? 0) > 0)
    .sort((first, second) => (data.manufacturerCounts[second.id] ?? 0) - (data.manufacturerCounts[first.id] ?? 0))[0] : undefined;
  const completed = familiarRepair(catalogue, ranking);
  return <>
    <section className="overview-hero premium-hero">
      <div className="stack premium-hero-main">
        <div className="hero-copy">
          <h1 ref={heading} tabIndex={-1}>Repair workspace</h1>
          <p>{canSupply ? "Review shared requests and find parts in your catalogue." :
            "Find the right component, check the evidence and price the repair."}</p>
        </div>
        <DashboardSearch onStart={onStart} />
        {status === "fixture" && <div className="examples"><span>Try an example</span>{["Arcfield A14", "AX-T14-201", "Arcfield A14 touchpad stopped clicking"].map(value =>
          <button className="example" type="button" key={value} onClick={() => onStart(undefined, value)}>
            {value}</button>)}</div>}
        {status === "fixture" && <p className="hint">Demo catalogue · Synthetic devices, evidence and sample offers</p>}
      </div>
      {!account && <div className="hero-guide">
        <Compass size={25} aria-hidden />
        <h2>What you can check</h2>
        <ul>
          <li>Which device or part you have</li>
          <li>What fits and what you still need to confirm</li>
          <li>How much the repair could cost</li>
        </ul>
      </div>}
    </section>
      {completed && <div className="actions">
        <button type="button" className="button secondary" onClick={() => onStart(completed.model, "", false, completed.componentId)}>Start a similar repair</button>
        <span className="hint">Based on your confirmed repair history on this browser</span>
      </div>}
    {data.recent.length === 0 && data.jobs.length === 0 ? <Panel title="Saved devices and repairs" icon={Bookmark}
      description={account ? "Devices and repairs you save to this account appear in History." : "When local history is on, saved records appear in History on this browser."}>
      <button className="button quiet" onClick={onHistory}>View history <ArrowRight size={16} aria-hidden /></button>
    </Panel> : <div className="overview-board">
      <Panel title="Recent devices" icon={Laptop} description={account ? "Models saved to this account." : "Devices confirmed on this browser."}>
        {data.recent.length ? <ul className="item-list">{data.recent.map(id => <li key={id}>
          <strong>{modelLabel(catalogue, id)}</strong><button className="button secondary" onClick={() => onStart(id)}>Use device</button>
        </li>)}</ul> : <Empty>No recent devices yet.</Empty>}
      </Panel>
      <Panel title="Saved repairs" icon={Bookmark} description="Pick up a previously saved repair.">
        <JobList jobs={data.jobs.slice(0, 3)} onOpen={onOpen} />
        <button className="button quiet" onClick={onHistory}>View history <ArrowRight size={16} aria-hidden /></button>
      </Panel>
    </div>}
    <details ref={restoreTools} className="disclosure workspace-tools" onToggle={event => {
      if (event.currentTarget.open) setShowTools(true);
    }}>
      <summary>Explore PartLink tools{!account && " and local activity"}</summary>
      {showTools && <><ModuleCards onOpen={onModule} />
        {!account && <Panel title="Activity" description="Local workspace totals.">
          {data.preferences.remember ? <dl className="activity-stats">
            <div><dt>Confirmations</dt><dd>{Object.values(data.manufacturerCounts).reduce((sum, count) => sum + count, 0)}</dd></div>
            <div><dt>Saved jobs</dt><dd>{data.jobs.length}</dd></div>
            {frequent && <div><dt>Most selected</dt><dd>{frequent.name}</dd></div>}
          </dl> : <Empty>Activity appears after you turn on local history.</Empty>}
        </Panel>}
      </>}
    </details>
  </>;
}

function DashboardSearch({ onStart }: { onStart: (modelId?: string, query?: string, scan?: boolean) => void }) {
  const router = useRouter();
  const canSearch = useSyncExternalStore(hydrationSubscription, () => true, () => false);
  return <div className="hero-actions">
    <form className="search-bar" aria-busy={!canSearch} onSubmit={event => {
      event.preventDefault();
      const value = new FormData(event.currentTarget).get("lookup");
      if (typeof value !== "string" || !value.trim()) return;
      if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "assistant") {
        try { sessionStorage.setItem("partlink.assistant.question", value.trim()); }
        catch { onStart(undefined, value.trim()); return; }
        router.push("/assistant");
      } else onStart(undefined, value.trim());
    }}>
      <Search size={21} aria-hidden />
      <label className="sr-only" htmlFor="overview-lookup">Search the repair catalogue</label>
      <input id="overview-lookup" name="lookup" placeholder="Model, part or symptom…" required
        autoComplete="off" spellCheck={false} maxLength={320} />
      <div className="search-choices">
        <button className="button secondary search-submit" type="submit" disabled={!canSearch}>Search</button>
        <button className="button primary search-submit" value="assistant" type="submit" disabled={!canSearch}>Ask assistant</button>
      </div>
    </form>
    <div className="actions">
      <button className="button secondary" type="button" disabled={!canSearch} onClick={() => onStart(undefined, "", true)}><Camera size={18} aria-hidden />Scan a device label</button>
      <button className="button quiet" type="button" disabled={!canSearch} onClick={() => onStart()}><Plus size={18} aria-hidden />New repair job</button>
    </div>
  </div>;
}

function History({ data, onOpen, onStart }: { data: WorkspaceData; onOpen: (job: SavedJob) => void; onStart: () => void }) {
  const { catalogue } = useWorkspaceCatalogue();
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [deleted, setDeleted] = useState<SavedJob | null>(null);
  const filtered = data.jobs.filter(job => {
    const part = catalogue.parts.find(item => item.id === job.draft.partId);
    const category = catalogue.components.find(item => item.id === job.draft.componentId);
    return [modelLabel(catalogue, job.draft.modelId), part?.partNumber, category?.name].join(" ").toLowerCase().includes(query.trim().toLowerCase());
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
    {data.recent.length ? <ul className="item-list">{data.recent.map(id => <li key={id}>{modelLabel(catalogue, id)}</li>)}</ul>
      : <Empty>No recent devices yet.</Empty>}
    <button className="button secondary" onClick={onStart}>Identify a device</button>
  </Panel>
  </div>;
}

function JobList({ jobs, onOpen, onDelete }: {
  jobs: SavedJob[]; onOpen: (job: SavedJob) => void; onDelete?: (id: string) => void;
}) {
  const { catalogue } = useWorkspaceCatalogue();
  if (!jobs.length) return <Empty>There are no saved repairs.</Empty>;
  return <ul className="item-list">{jobs.map(job => <li key={job.id}>
    <span><strong>{modelLabel(catalogue, job.draft.modelId)}</strong><small>{catalogue.components.find(item =>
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

function RankingPanel({ ranking, account, onSave }: { ranking: RankingPreferences; account: boolean; onSave: (value: RankingPreferences) => void }) {
  const { catalogue } = useWorkspaceCatalogue();
  const [form, setForm] = useState(ranking);
  const [budget, setBudget] = useState(form.budget ? String(form.budget.minor / 10 ** currencies[form.budget.currency]) : "");
  const [currency, setCurrency] = useState(form.budget?.currency ?? "UGX");
  const [issue, setIssue] = useState("");
  const feedbackLabels = { device: "Confirmed device", identifier: "Confirmed printed identifier", selected: "Selected component",
    completed: "Confirmed completed repair", rejected: "Rank lower", question: "Answered configuration question" };
  return <Panel title="PartAdapt suggestions" description={account ? "Personalization for this account stays in this browser." :
    "Personalization for this guest workspace stays in this browser."}>
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      if (!form.enabled) { onSave(defaultRanking); return; }
      try {
        const minor = budget.trim() ? parseMoney(budget, currency) : 0;
        if (minor > 1_000_000_000) throw new Error("Enter a smaller budget.");
        onSave({ ...form, budget: minor ? { currency, minor } : undefined });
        setIssue("");
      } catch (error) { setIssue(errorMessage(error)); }
    }}>
      <label className="check"><input type="checkbox" checked={form.enabled} onChange={event => {
        setForm(event.target.checked ? { ...form, enabled: true } : defaultRanking);
      }} />Personalize candidate ranking on this device</label>
      <label>Preferred manufacturer<select value={form.preferredManufacturerId} disabled={!form.enabled}
        onChange={event => setForm({ ...form, preferredManufacturerId: event.target.value })}>
        <option value="">No preference</option>
        {catalogue.manufacturers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <div className="fields two">
        <label>Preferred component condition<select value={form.condition ?? ""} disabled={!form.enabled}
          onChange={event => setForm({ ...form, condition: preferredConditions.find(item => item === event.target.value) })}>
          <option value="">No preference</option>
          {preferredConditions.map(value => <option key={value} value={value}>{value[0]!.toUpperCase() + value.slice(1)}</option>)}
        </select></label>
        <label>Budget currency<select value={currency} disabled={!form.enabled} onChange={event => {
          if (isCurrency(event.target.value)) setCurrency(event.target.value);
        }}>{Object.keys(currencies).map(value => <option key={value}>{value}</option>)}</select></label>
        <label>Preferred landed budget<input inputMode="decimal" maxLength={18} value={form.enabled ? budget : ""} disabled={!form.enabled}
          onChange={event => setBudget(event.target.value)} /></label>
      </div>
      {form.supplierId && <div className="actions"><span>Preferred supplier · code ending {form.supplierId.slice(-6)}</span>
        <button type="button" className="button quiet" onClick={() => onSave({ ...ranking, supplierId: undefined })}>Clear preferred supplier</button></div>}
      <p className="hint">PartAdapt remembers explicit choices and confirmed outcomes. Images and search text are excluded. Saving with personalization off clears this learning history.</p>
      {issue && <Feedback error>{issue}</Feedback>}
      <div className="actions">
        <button className="button primary">Save ranking preferences</button>
        <button type="button" className="button secondary" disabled={!ranking.enabled}
          onClick={() => { const cleared = { ...defaultRanking, enabled: true }; setForm(cleared); onSave(cleared); }}>Reset ranking</button>
      </div>
    </form>
    {(ranking.feedback?.length || Object.keys(ranking.corrections).length) ? <details className="disclosure">
      <summary>Remembered feedback</summary>
      <ul className="item-list">{[...(ranking.feedback ?? [])].reverse().map(entry => {
        const label = entry.kind === "device" ? modelLabel(catalogue, entry.id) : entry.kind === "question" ?
          catalogue.models.find(model => model.id === entry.model)?.fields.find(field => field.id === entry.id)?.label :
          catalogue.parts.find(part => part.id === entry.id)?.partNumber;
        return <li key={[entry.kind, entry.id, entry.model].join(":")}><span>{label}
          <small>{feedbackLabels[entry.kind]}</small></span><button type="button" className="button quiet"
          aria-label={"Forget " + feedbackLabels[entry.kind] + " " + label} onClick={() => onSave({ ...ranking,
            feedback: ranking.feedback?.filter(item => item !== entry),
            corrections: entry.kind === "device" ? Object.fromEntries(Object.entries(ranking.corrections).filter(([, id]) => id !== entry.id)) : ranking.corrections,
          })}>Forget</button></li>;
      })}{Object.entries(ranking.corrections).map(([group, id]) => <li key={group}><span>{modelLabel(catalogue, id)}<small>Confirmed model correction</small></span>
        <button type="button" className="button quiet" aria-label={"Forget model correction for " + modelLabel(catalogue, id)}
          onClick={() => onSave({ ...ranking, corrections: Object.fromEntries(Object.entries(ranking.corrections).filter(([key]) => key !== group)) })}>Forget</button></li>)}</ul>
    </details> : null}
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

      <p className="hint">Keep this page open during an outage. Search and stages already opened can continue. Reconnect to load the app, unopened stages and the label reader.</p>
      <a className="button quiet" href="/about">About PartLink <ArrowRight size={16} aria-hidden /></a>
    </Panel>
  </div>;
}
