"use client";

import { useSyncExternalStore } from "react";
import { emptyWorkspace, readWorkspace, workspaceKey, writeWorkspace } from "../workflow/storage.ts";
import type { Workspace } from "../workflow/storage.ts";

const initial = { data: emptyWorkspace, error: "" };
let snapshot = initial;
let ready = false;
let readFailed = false;
const listeners = new Set<() => void>();

function load() {
  try {
    const data = readWorkspace(window.localStorage);
    snapshot = data === emptyWorkspace ? initial : { data, error: "" };
    readFailed = false;
  } catch {
    readFailed = true;
    snapshot = { ...snapshot, error: "Local storage is unavailable or unreadable. You can work in this session." };
  }
}

function notify() {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key === null || event.key === workspaceKey) {
    load();
    notify();
  }
}

function current() {
  if (!ready) {
    ready = true;
    load();
  }
  return snapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

export function useWorkspace() {
  return useSyncExternalStore(subscribe, current, () => initial);
}

export function updateWorkspace(update: (data: Workspace) => Workspace) {
  const previous = current();
  const data = update(previous.data);
  if (data === previous.data) return !previous.error;
  try {
    if (readFailed) throw new Error("Unreadable storage is protected from replacement.");
    writeWorkspace(window.localStorage, data);
    snapshot = { data, error: "" };
  } catch {
    snapshot = { data, error: "Changes are available for this session only because browser storage could not be written." };
  }
  notify();
  return !snapshot.error;
}

export function deleteWorkspace() {
  try {
    window.localStorage.removeItem(workspaceKey);
    readFailed = false;
    snapshot = initial;
  } catch {
    readFailed = true;
    snapshot = { data: emptyWorkspace, error: "This session was cleared. Browser storage could not be removed. Clear site data in browser settings." };
  }
  notify();
  return !snapshot.error;
}
