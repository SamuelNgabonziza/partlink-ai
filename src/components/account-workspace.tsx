"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { modelLabel, type WorkspaceCatalogue } from "../catalogue/workspace-catalogue";
import { WorkspaceCatalogueContext } from "./workspace-catalogue";
import { currencies, formatMoney, isCurrency } from "../workflow/quotation";
import { emptyWorkspace, readWorkspace } from "../workflow/storage";
import type { Preferences, SavedJob, Workspace as WorkspaceData } from "../workflow/storage";
import { createSyncStore } from "../sync/client-store";
import { sessionBoundary } from "../auth/session-boundary";
import { readPayload, recordRef, repairPayload } from "../sync/contracts";
import type { Kind, StoredJobPayload, SyncPayload } from "../sync/contracts";
import { verdictLabels } from "../workflow/repair";
import type { RepairDraft } from "../workflow/repair-draft";
import type { SourcingHistoryEntry } from "../workflow/reverse-sourcing";
import { RepairWorkspace } from "./workspace";
import { AppearancePicker } from "./appearance";
import { Empty, Feedback, Panel, errorMessage } from "./ui";
import "../app/sync.css";

export function AccountWorkspace({ owner, account, experience, workspaceLabel, accountMenu, initialRepair, canSource, canSupply, sourcingHistory, catalogueContext }: {
  owner: string; account: string; experience: "Consumer" | "Technician" | "Supplier" | null; workspaceLabel: string; accountMenu: ReactNode;
  initialRepair?: RepairDraft | undefined;
  catalogueContext: WorkspaceCatalogue;
  canSource: boolean;
  canSupply: boolean;
  sourcingHistory: SourcingHistoryEntry[] | null;
}) {
  const { catalogue, status } = catalogueContext;
  const fixture = status === "fixture";
  const [store] = useState(() => createSyncStore(owner));
  const state = useSyncExternalStore(store.subscribe, store.snapshot, store.serverSnapshot);

  useEffect(() => {
    store.initialize();
    const online = () => { void store.checkSession(); if (store.snapshot().enabled) void store.flush(); };
    const boundary = (value: unknown) => { if (value !== "owner-" + owner) store.lock(); };
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(sessionBoundary);
      channel.onmessage = event => boundary(event.data);
    } catch { /* The storage event still carries session changes. */ }
    const changed = (event: StorageEvent) => {
      if (event.key === sessionBoundary || event.key === null) boundary(event.newValue);
      else store.storageChanged(event.key, event.newValue === null);
    };
    const detect = () => { if (document.visibilityState === "visible") void store.checkSession(); };
    const hide = () => { document.documentElement.dataset.workspaceHidden = "true"; store.stop(); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener("online", online);
    window.addEventListener("storage", changed);
    window.addEventListener(sessionBoundary, store.lock);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", detect);
    return () => {
      store.stop();
      channel?.close();
      window.removeEventListener("online", online);
      window.removeEventListener("storage", changed);
      window.removeEventListener(sessionBoundary, store.lock);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", detect);
      delete document.documentElement.dataset.workspaceHidden;
    };
  }, [store, owner]);

  const [notice, setNotice] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [deleting, setDeleting] = useState<{ kind: Kind; id: string; name: string } | null>(null);
  const deletionDialog = useRef<HTMLDialogElement>(null);
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);
  const retained = new Map(Object.entries(state.records).map(([key, item]) => [key, item.payload]));
  const revisions = new Map(Object.entries(state.records).map(([key, item]) => [key, item.revision]));
  for (const { operation } of state.queue) {
    const key = recordRef(operation.kind, operation.id);
    retained.set(key, operation.payload);
    revisions.set(key, operation.base + 1);
  }
  const pendingFor = (key: string) => state.queue.filter(({ operation }) => recordRef(operation.kind, operation.id) === key);
  const defaults = retained.get("preferences/defaults");
  const preferences = defaults && "preferences" in defaults ? defaults.preferences : emptyWorkspace.preferences;
  const jobs: SavedJob[] = [];
  const recent: string[] = [];
  for (const value of retained.values()) {
    if (value && "job" in value && (fixture || (value.job.revision === catalogue.revisionId &&
      !value.job.draft.offers.some(offer => offer.simulated)))) jobs.push(value.job);
    if (value && "modelId" in value && (fixture || catalogue.models.some(model => model.id === value.modelId))) recent.push(value.modelId);
  }
  jobs.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const historyQuery = historySearch.trim().toLowerCase();
  const matchesHistory = (...values: (string | undefined)[]) => values.join(" ").toLowerCase().includes(historyQuery);
  const visibleJobs = jobs.filter(job => matchesHistory(modelLabel(catalogue, job.draft.modelId),
    catalogue.parts.find(part => part.id === job.draft.partId)?.partNumber, job.savedAt.slice(0, 10)));
  const visibleDevices = recent.filter(id => matchesHistory(modelLabel(catalogue, id), id));
  const visibleSourcing = sourcingHistory?.filter(entry => matchesHistory(entry.model, entry.partNumber));
  const data: WorkspaceData = { ...emptyWorkspace, jobs, recent, preferences };
  const base = (kind: Kind, id: string) => revisions.get(recordRef(kind, id)) ?? 0;

  function act(action: () => void) {
    setNotice("");
    try { action(); } catch (error) { setNotice(errorMessage(error)); }
  }

  function queue(kind: Kind, id: string, revision: number, payload: SyncPayload | null) {
    store.add(kind, id, revision, payload);
    void store.flush();
  }

  function saveDevice(modelId: string) {
    if (retained.get("device/" + modelId)) return;
    queue("device", modelId, base("device", modelId), { version: 1, modelId });
  }

  function prepareDelete(kind: Kind, id: string, name: string, trigger: HTMLButtonElement) {
    deleteTrigger.current = trigger;
    setDeleting({ kind, id, name });
    deletionDialog.current?.showModal();
  }

  function mark(kind: Kind, id: string) {
    const pending = pendingFor(recordRef(kind, id));
    if (pending.some(item => item.status === "conflict")) return "Conflict requires attention";
    if (pending.some(item => item.status === "failed")) return "Synchronization failed";
    return pending.length ? "Pending synchronization" : "Saved to cloud";
  }

  if (state.locked) return <main className="content"><h1>Account workspace</h1>
    <Feedback>{state.message}</Feedback><a className="button secondary" href="/account/workspace">Reopen account workspace</a>
    <p><Link href="/guest" prefetch={false}>Continue to guest workspace</Link></p></main>;

  const heading = <section className="sync-banner" aria-label="Account synchronization">
    <div><span role="status">{state.syncing ? "Synchronizing…" : !state.ready ? (state.message ? "Device storage unavailable" : "Preparing device storage…") :
        state.queue.length ? state.queue.length + " pending " + (state.queue.length === 1 ? "change" : "changes") :
          state.readFailed ? "Cloud history unavailable" : !state.loaded ? "Loading cloud history…" : "No pending changes"}</span>
    </div>
    <a href="/account/workspace#settings">Sync settings</a>
    {state.message && state.message !== "Saved to cloud." && <span className="sync-detail" role="status">{state.message}</span>}
    {notice && <span role="alert">{notice}</span>}
  </section>;

  const historyMessage = state.readFailed ? "Cloud history is unavailable. Refresh when connected." :
    !state.loaded ? "Loading cloud history…" : "";
  const controls = <div className="stack">
    {state.message === "Saved to cloud." && <Feedback>{state.message}</Feedback>}
    <div className="grid two">
      <Panel title="Synchronization" description="Save changes explicitly. Setup on this device controls automatic retry.">
        <label className="check"><input type="checkbox" checked={state.enabled} disabled={!state.ready}
          onChange={event => act(() => store.setEnabled(event.target.checked))} />Resume pending changes automatically on this device</label>
        <p className="hint">One-time saves and imports are available with automatic retry turned off. Imported guest records stay on this device.</p>
        <div className="actions">
          <button className="button secondary" type="button" onClick={() => void store.refresh()}>Refresh cloud history</button>
          <button className="button secondary" type="button" onClick={() => void store.flush(true)}
            disabled={!state.ready || !state.queue.length || state.syncing}>Retry pending changes</button>
        </div>
      </Panel>
      <Panel title="Appearance" description="Follow this device or choose a theme.">
        <AppearancePicker onSave={() => undefined} />
      </Panel>
      {fixture && <ImportLocal catalogue={catalogue} account={account} automaticRetry={state.enabled} disabled={!state.ready} existing={retained} onImport={(items, enable) => {
        for (const item of items) store.add(item.kind, item.id, 0, item.payload);
        if (enable !== state.enabled) store.setEnabled(enable);
        void store.flush();
      }} />}
      <CloudPreferences key={JSON.stringify(preferences)} preferences={preferences} disabled={!state.ready}
        onSave={values => act(() => queue("preferences", "defaults", base("preferences", "defaults"),
          { version: 1, preferences: values }))} />
    </div>
    {fixture && <Panel title="Pending changes" description="Discarding a queued change removes its local copy from this device. To delete a cloud record, use Cloud history. A request already sent may still finish.">
      {state.queue.length ? <ul className="item-list">{state.queue.map(item => {
        const { operation, status, remote } = item;
        const name = operation.payload && "job" in operation.payload ? modelLabel(catalogue, operation.payload.job.draft.modelId) :
          operation.kind === "device" ? modelLabel(catalogue, operation.id) : operation.kind === "preferences" ? "Repair defaults" : "Repair";
        const first = pendingFor(recordRef(operation.kind, operation.id))[0] === item;
        return <li key={operation.operationId}><span><strong>{name}</strong><small>{status === "conflict" ?
          "Conflict requires attention" : status === "failed" ? "Synchronization failed" : "Pending synchronization"}</small>
          {status === "conflict" && <small>{remote?.payload ? "Cloud revision " + remote.revision + " has changed." : "The cloud copy is missing or was deleted."}</small>}</span>
          {first && <div className="actions">
            <button type="button" className="button secondary" disabled={state.syncing}
              onClick={() => act(() => store.resolve(item, false))}>{status === "conflict" ? "Use cloud version" : "Discard local changes"}</button>
            {status === "conflict" && <button type="button" className="button secondary" disabled={state.syncing}
              onClick={() => act(() => store.resolve(item, true))}>Replace with my changes</button>}
          </div>}
        </li>;
      })}</ul> : <Empty>No pending changes on this device.</Empty>}
    </Panel>}
    <p className="hint">Keep this workspace open to queue changes during an outage. Opening it again requires an online session check.</p>
  </div>;

  return <WorkspaceCatalogueContext.Provider value={catalogueContext}><div className="sync-protected">
    <RepairWorkspace data={data} error="" accountMenu={accountMenu} initialRepair={initialRepair} update={apply => {
      const next = apply(data);
      if (fixture && state.enabled && preferences.remember && next.recent[0] && next.recent[0] !== data.recent[0]) {
        act(() => saveDevice(next.recent[0]!));
      }
      return true;
    }} account={{
      canSource, canSupply,
      owner, banner: heading, settings: controls, canSave: state.ready, label: workspaceLabel, experience,
      assessed: id => {
        const item = retained.get("repair/" + id);
        return Boolean(item && "assessed" in item && item.assessed);
      },
      base: id => base("repair", id),
      save: (job, version, assessed) => queue("repair", job.id, version, repairPayload(job, assessed)),
      saveDevice,
      repairStatus: id => {
        const key = recordRef("repair", id);
        if (!retained.get(key)) return "";
        const status = mark("repair", id);
        return status === "Saved to cloud" ? "Saved to cloud." : status;
      },
      deviceStatus: id => {
        if (!retained.get(recordRef("device", id))) return "";
        const status = mark("device", id);
        return status === "Saved to cloud" ? "Device saved to your account. Find it in History." :
          status === "Pending synchronization" ? "Device queued on this browser. Waiting to save to your account." :
          status + ". Open Sync settings to review this device.";
      },
      renderHistory: (open, start) => <div className="grid history-layout">
        <label className="history-search account-history-search">Search account History
          <input type="search" value={historySearch} maxLength={100} onChange={event => setHistorySearch(event.target.value)} placeholder="Device, part or saved date" />
        </label>
        <Panel title="Cloud repair history" description="Open saved repairs to recover a draft or update its quotation.">
          {visibleJobs.length ? <ul className="item-list">{visibleJobs.map(job => {
            const value = retained.get("repair/" + job.id) as StoredJobPayload | undefined;
            return <li key={job.id}><span><strong>{modelLabel(catalogue, job.draft.modelId)}</strong><small>{mark("repair", job.id)}</small>
              {value?.assessment && <small>Synthetic fit · {verdictLabels[value.assessment.verdict]}</small>}
              {value?.quotation && <small>{formatMoney(value.quotation.totals.revenueMinor, job.draft.currency)} estimated quote</small>}
              <small>Saved <time dateTime={job.savedAt}>{job.savedAt.slice(0, 10)}</time></small>
              </span><div className="actions">
                <button type="button" className="button secondary" onClick={() => open(job)}>Open job</button>
                {state.records["repair/" + job.id]?.payload && <button type="button" className="button quiet"
                  onClick={event => prepareDelete("repair", job.id, modelLabel(catalogue, job.draft.modelId), event.currentTarget)}>Delete cloud repair</button>}
              </div></li>;
          })}</ul> : <Empty>{historyMessage || (historyQuery ? "No saved repairs match this search." : "No repairs saved to this account yet.")}</Empty>}
          <div className="actions"><button type="button" className="button secondary" onClick={start}>Start a repair</button>
            <button type="button" className="button quiet" onClick={() => void store.refresh()}>Refresh cloud history</button>
            {state.next && <button type="button" className="button quiet" onClick={() => void store.refresh(true)}>Load more account records</button>}</div>
        </Panel>
        <Panel title="Saved devices" description="These model selections belong to your PartLink account.">
          {visibleDevices.length ? <ul className="item-list">{visibleDevices.map(id => <li key={id}><span><strong>{modelLabel(catalogue, id)}</strong>
            <small>{mark("device", id)}</small></span>{state.records["device/" + id]?.payload && <button type="button" className="button quiet"
              onClick={event => prepareDelete("device", id, modelLabel(catalogue, id), event.currentTarget)}>Delete cloud device</button>}</li>)}</ul>
            : <Empty>{historyMessage || (historyQuery ? "No saved devices match this search." : "No devices saved to this account yet.")}</Empty>}
        </Panel>
        {canSource && <Panel title="Accepted sourcing estimates" description="Reopen the selected parts and supplier costs from your requests.">
          {visibleSourcing?.length ? <ul className="item-list">{visibleSourcing.map(entry => <li key={entry.requestId}>
            <span><strong>{entry.model}</strong><small>{entry.partNumber} · {formatMoney(entry.sourcingMinor, entry.currency)} sourcing cost</small>
              {entry.training && <small>Synthetic demonstration</small>}</span>
            <Link className="button secondary" prefetch={false}
              href={"/account/sourcing?request=" + encodeURIComponent(entry.requestId) + "&quote=1"}>Open accepted terms</Link>
          </li>)}</ul> : <Empty>{sourcingHistory ? (historyQuery ? "No accepted offers match this search." : "No accepted offers in your sourcing history yet.") : "Sourcing history is temporarily unavailable."}</Empty>}
        </Panel>}
      </div>,
    }} />
    <dialog className="system-dialog" ref={deletionDialog} onClose={() => {
      (deleteTrigger.current?.isConnected ? deleteTrigger.current : document.getElementById("main-content"))?.focus();
    }} aria-labelledby="cloud-delete-title">
      <div className="stack"><h2 id="cloud-delete-title">Delete cloud record?</h2>
        <p>{deleting?.name} will be removed from your account on all devices after synchronization. Any original guest copy stays on this device.</p>
        <div className="actions"><button autoFocus type="button" className="button secondary" onClick={() => deletionDialog.current?.close()}>Cancel</button>
          <button type="button" className="button danger" disabled={!state.ready} onClick={() => {
            deletionDialog.current?.close();
            if (deleting) act(() => queue(deleting.kind, deleting.id, base(deleting.kind, deleting.id), null));
          }}>Delete cloud record</button></div>
      </div>
    </dialog>
  </div></WorkspaceCatalogueContext.Provider>;
}

type ImportItem = { kind: Kind; id: string; payload: SyncPayload };

function ImportLocal({ catalogue, account, automaticRetry, disabled, existing, onImport }: {
  catalogue: WorkspaceCatalogue["catalogue"]; account: string; automaticRetry: boolean; disabled: boolean; existing: Map<string, SyncPayload | null>;
  onImport: (items: ImportItem[], enable: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [items, setItems] = useState<{ item: ImportItem; label: string }[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [enable, setEnable] = useState(false);
  const [error, setError] = useState("");

  function prepare() {
    setError("");
    setSelected([]);
    setEnable(automaticRetry);
    setItems([]);
    let skipped = 0;
    try {
      const guest = readWorkspace(localStorage);
      const options: { item: ImportItem; label: string }[] = [];
      for (const job of guest.jobs) {
        try {
          options.push({ item: { kind: "repair", id: job.id, payload: repairPayload(job, Boolean(job.draft.partId)) },
            label: modelLabel(catalogue, job.draft.modelId) + " repair · " + job.savedAt.slice(0, 10) });
        } catch { skipped++; }
      }
      for (const id of guest.recent) {
        options.push({ item: { kind: "device", id, payload: readPayload("device", id, { version: 1, modelId: id }) },
          label: modelLabel(catalogue, id) + " device" });
      }
      options.push({ item: { kind: "preferences", id: "defaults", payload: { version: 1,
        preferences: { ...guest.preferences, remember: false } } }, label: "Repair defaults (" + guest.preferences.currency + ")" });
      setItems(options);
      if (skipped) setError(skipped + " repair records could not be imported. Original copies remain on this device.");
    } catch { setError("The guest workspace could not be read."); }
    dialog.current?.showModal();
  }

  return <Panel title="Import from this device" description="Choose saved guest records to copy into your account.">
    <button type="button" className="button secondary" ref={trigger} disabled={disabled} onClick={prepare}>Review local records</button>
    <dialog className="system-dialog sync-import" ref={dialog} onClose={() => trigger.current?.focus()} aria-labelledby="sync-import-title">
      <form className="stack" onSubmit={event => {
        event.preventDefault();
        const chosen = items.filter(({ item }) => {
          const key = recordRef(item.kind, item.id);
          return selected.includes(key) && !existing.get(key);
        }).map(({ item }) => item);
        if (!chosen.length) return;
        try { onImport(chosen, enable); dialog.current?.close(); }
        catch { setError("Storage could not save every selection. Review the pending changes before retrying."); }
      }}>
        <h2 id="sync-import-title">Import local records</h2>
        <p>Chosen records will belong to <strong>{account}</strong>. Repairs include configuration, sourcing requirements, supplier labels and prices, and quotation amounts. Guest originals, images, device-label text, location, supplier notes and edited enquiry text stay on this device.</p>
        {error && <Feedback error>{error}</Feedback>}
        <fieldset>
          <legend>Records available on this device</legend>
          {items.map(({ item, label }) => {
            const key = recordRef(item.kind, item.id);
            const imported = Boolean(existing.get(key));
            return <label className="check" key={key}><input type="checkbox" checked={selected.includes(key)} disabled={imported}
              onChange={event => setSelected(previous => event.target.checked ? [...previous, key] : previous.filter(item => item !== key))} />
              {label}{imported ? " (already saved or pending)" : ""}</label>;
          })}
          {!items.length && <p>No importable local records are available.</p>}
        </fieldset>
        <label className="check"><input type="checkbox" checked={enable} onChange={event => setEnable(event.target.checked)} />
          Resume future queued changes automatically on this device</label>
        <div className="actions">
          <button autoFocus type="button" className="button secondary" onClick={() => dialog.current?.close()}>Continue later</button>
          <button className="button primary" disabled={!selected.length}>Import selected records ({selected.length})</button>
        </div>
      </form>
    </dialog>
  </Panel>;
}

function CloudPreferences({ preferences, disabled, onSave }: {
  preferences: Preferences; disabled: boolean; onSave: (value: Preferences) => void;
}) {
  const [values, setValues] = useState(preferences);
  return <Panel title="Account repair defaults" description="These preferences are available on other devices after you save them.">
    <form className="stack" onSubmit={event => { event.preventDefault(); onSave(values); }}>
      <label>Preferred currency<select value={values.currency} onChange={event => {
        const currency = event.target.value;
        if (isCurrency(currency)) setValues(previous => ({ ...previous, currency }));
      }}>{Object.keys(currencies).map(currency => <option key={currency}>{currency}</option>)}</select></label>
      <label>Preferred component category<select value={values.category} onChange={event =>
        setValues(previous => ({ ...previous, category: event.target.value === "touchpad" ? "touchpad" : "keyboard" }))}>
        <option value="keyboard">Keyboard</option><option value="touchpad">Touchpad</option>
      </select></label>
      <label className="check"><input type="checkbox" checked={values.remember}
        onChange={event => setValues(previous => ({ ...previous, remember: event.target.checked }))} />
        Save confirmed devices automatically while automatic retry is enabled</label>
      <p className="hint">Turning this off stops additions. To remove past entries, use Cloud history.</p>
      <button className="button primary" disabled={disabled}>Save account defaults</button>
    </form>
  </Panel>;
}
