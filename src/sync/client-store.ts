import { object, readOperation, recordRef } from "./contracts.ts";
import type { CloudRecord, Kind, Operation, Result, SyncPayload } from "./contracts.ts";

const accountKey = (owner: string) => "partlink.sync.v1." + owner + ".";
const outboxPrefix = (owner: string) => accountKey(owner) + "outbox.";
type Pending = { operation: Operation; status: "pending" | "conflict" | "failed"; remote?: CloudRecord | null };
export type SyncState = {
  loaded: boolean; readFailed: boolean; ready: boolean; locked: boolean; enabled: boolean; syncing: boolean; message: string;
  records: Record<string, CloudRecord>; queue: Pending[]; next: string | null;
};
const initial: SyncState = { loaded: false, readFailed: false, ready: false, locked: false, enabled: false, syncing: false, message: "", records: {}, queue: [], next: null };

export function createSyncStore(owner: string) {
  let state = initial;
  const listeners = new Set<() => void>();
  let active: AbortController | undefined;
  let reading: AbortController | undefined;

  function change(patch: Partial<SyncState>) {
    state = { ...state, ...patch };
    for (const notify of listeners) notify();
  }

  function recoverQueue() {
    const items: Pending[] = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(outboxPrefix(owner))) continue;
      const entry = JSON.parse(localStorage.getItem(key) ?? "null");
      const operation = readOperation(entry?.operation);
      if (key !== outboxPrefix(owner) + operation.operationId) throw new Error("Pending changes could not be read.");
      if (!object(entry) || !["pending", "failed", "conflict"].includes(String(entry.status))) throw new Error("Invalid queued status.");
      if (entry.status === "conflict") {
        const remote = entry.remote;
        if (remote !== null && (!object(remote) || remote.kind !== operation.kind || remote.record_id !== operation.id ||
            typeof remote.revision !== "number" || !Number.isInteger(remote.revision) || remote.revision < 1)) throw new Error("Invalid conflict version.");
        items.push({ operation, status: "conflict", remote: remote as CloudRecord | null });
      } else items.push({ operation, status: entry.status === "failed" ? "failed" : "pending" });
    }
    return items.sort((a, b) => a.operation.base - b.operation.base);
  }

  function remember(entry: Pending) {
    localStorage.setItem(outboxPrefix(owner) + entry.operation.operationId, JSON.stringify(entry));
  }

  function remove(entry: Pending) {
    localStorage.removeItem(outboxPrefix(owner) + entry.operation.operationId);
    change({ queue: state.queue.filter(item => item.operation.operationId !== entry.operation.operationId) });
  }

  function updatePending(entry: Pending) {
    remember(entry);
    change({ queue: state.queue.map(item => item.operation.operationId === entry.operation.operationId ? entry : item) });
  }

  function accept(record: CloudRecord) {
    const key = recordRef(record.kind, record.record_id);
    if ((state.records[key]?.revision ?? 0) <= record.revision) change({ records: { ...state.records, [key]: record } });
  }

  function lock() {
    active?.abort();
    reading?.abort();
    change({ locked: true, syncing: false, records: {}, queue: [], message: "Your account session changed. Reopen your workspace to continue." });
  }

  async function call(params: string, signal: AbortSignal, operation?: Operation) {
    return fetch("/api/account/sync" + params, {
      method: operation ? "POST" : "GET", cache: "no-store",
      headers: { "X-PartLink-Account": owner, ...(operation ? { "Content-Type": "application/json" } : {}) },
      ...(operation ? { body: JSON.stringify(operation) } : {}), signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    });
  }

  async function refresh(more = false) {
    if (state.locked || reading) return;
    const request = new AbortController();
    reading = request;
    const previous = state.records;
    try {
      const cursor = more ? state.next : null;
      const response = await call(cursor ? "?cursor=" + encodeURIComponent(cursor) : "", request.signal);
      if (request.signal.aborted) return;
      if (response.status === 401) { lock(); return; }
      if (!response.ok) throw new Error();
      const { items, next, unavailable } = await response.json() as { items: CloudRecord[]; next: string | null; unavailable: number };
      if (request.signal.aborted) return;
      // A refresh replaces the visible page. A write in progress retains its expected revision.
      const records = more ? { ...state.records } : {};
      for (const record of items) records[recordRef(record.kind, record.record_id)] = record;
      for (const [key, record] of Object.entries(state.records)) {
        if (record !== previous[key] && record.revision > (records[key]?.revision ?? 0)) records[key] = record;
      }
      change({ loaded: true, readFailed: false, records, next, message: unavailable ? "Some account records could not be read." : "" });
    } catch {
      if (!request.signal.aborted) change({ readFailed: true, message: "Cloud history is unavailable. Pending changes remain on this device." });
    } finally {
      if (reading === request) reading = undefined;
    }
  }

  function storageChanged(key: string, removed: boolean) {
    if (state.locked || !key.startsWith(accountKey(owner))) return;
    try {
      if (key === accountKey(owner) + "enabled") {
        const enabled = localStorage.getItem(key) === "1";
        change({ enabled });
        if (!enabled) active?.abort();
      } else if (key.startsWith(outboxPrefix(owner))) {
        change({ queue: recoverQueue() });
        if (removed) void refresh();
      }
    } catch { change({ ready: false, message: "Pending changes could not be read. New saves are paused." }); }
  }

  function setEnabled(enabled: boolean) {
    localStorage.setItem(accountKey(owner) + "enabled", enabled ? "1" : "0");
    change({ enabled });
    if (!enabled) active?.abort();
    else void flush();
  }

  function add(kind: Kind, id: string, base: number, payload: SyncPayload | null) {
    if (!state.ready || state.locked) throw new Error("The account session is unavailable.");
    const operation = readOperation({ operationId: crypto.randomUUID(), kind, id, base, payload });
    const entry: Pending = { operation, status: "pending" };
    remember(entry);
    change({ queue: [...state.queue, entry], message: "" });
    return operation;
  }

  function reference(entry: Pending) { return recordRef(entry.operation.kind, entry.operation.id); }

  async function flush(retry = false) {
    if (active || state.locked || !state.ready || !navigator.onLine) return;
    const request = new AbortController();
    active = request;
    change({ syncing: true });
    try {
      if (retry) for (const entry of state.queue.filter(item => item.status === "failed")) {
        updatePending({ operation: entry.operation, status: "pending" });
      }
      while (!request.signal.aborted) {
        const blocked = new Set(state.queue.filter(entry => entry.status !== "pending").map(reference));
        const entry = state.queue.find(item => item.status === "pending" && !blocked.has(reference(item)));
        if (!entry) break;
        const response = await call("", request.signal, entry.operation);
        if (request.signal.aborted) return;
        if (response.status === 401) { lock(); return; }
        if (response.status === 422) {
          updatePending({ ...entry, status: "failed" });
          change({ message: "A saved change is invalid. Discard it and save the corrected record." });
          continue;
        }
        if (!response.ok && response.status !== 409) throw new Error();
        const result = await response.json() as Result;
        if (request.signal.aborted) return;
        if (!(result.status === "saved" || result.status === "conflict") ||
            (result.status === "saved" && !result.record) ||
            (result.record && (result.record.kind !== entry.operation.kind || result.record.record_id !== entry.operation.id ||
              !Number.isInteger(result.record.revision)))) throw new Error("Invalid cloud acknowledgement.");
        if (result.record) accept(result.record);
        if (result.status === "conflict") updatePending({ ...entry, status: "conflict", remote: result.record });
        else {
          remove(entry);
          change({ message: entry.operation.payload ? "Saved to cloud." : "Cloud record deleted." });
        }
      }
    } catch {
      if (!request.signal.aborted) change({ message: "Synchronization failed. Changes are queued on this device. Retry when connected." });
    } finally {
      if (active === request) {
        active = undefined;
        change({ syncing: false });
      }
    }
  }

  function resolve(entry: Pending, replace: boolean) {
    const key = reference(entry);
    const chain = state.queue.filter(item => reference(item) === key);
    const last = chain.at(-1);
    if (replace && last && (last.operation.payload || entry.remote)) {
      // Persist the replacement first. An interruption leaves all edits recoverable.
      add(entry.operation.kind, entry.operation.id, entry.remote?.revision ?? 0, last.operation.payload);
    }
    for (const item of chain) remove(item);
    if (replace) void flush();
  }

  async function checkSession() {
    if (state.locked || !navigator.onLine) return;
    try {
      const response = await call("?session=1", AbortSignal.timeout(5000));
      if (response.status === 401) lock();
    } catch { /* The verified tab can continue queuing during a connection interruption. */ }
  }

  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener); },
    snapshot: () => state,
    serverSnapshot: () => initial,
    initialize() {
      try {
        change({ ready: true, enabled: localStorage.getItem(accountKey(owner) + "enabled") === "1", queue: recoverQueue() });
      } catch {
        change({ ready: false, message: "Device storage is unavailable. Pending changes are preserved and new saves are disabled." });
      }
      void refresh();
      if (state.enabled) void flush();
    },
    stop() { active?.abort(); reading?.abort(); active = undefined; reading = undefined; },
    refresh, setEnabled, add, flush, resolve, lock, checkSession, storageChanged,

  };
}
