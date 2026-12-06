"use client";

import { useSyncExternalStore } from "react";
import { catalogue } from "../workflow/demo-catalogue";
import { defaultRanking, readRanking } from "../workflow/part-adapt";
import type { RankingPreferences } from "../workflow/part-adapt";
import { readWorkspace } from "../workflow/storage";

export const accountRankingKey = (owner: string) => "partlink.adapt.v1." + owner;
const changed = "partlink-adapt-change";
const empty = () => null;

function subscribe(callback: () => void) {
  window.addEventListener(changed, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(changed, callback);
    window.removeEventListener("storage", callback);
  };
}

function snapshot(owner: string) {
  try {
    const data = localStorage.getItem(accountRankingKey(owner));
    return data && data.length <= 12_288 ? data : null;
  } catch { return null; }
}

function decode(data: string | null) {
  try { return data ? readRanking(catalogue, JSON.parse(data)) : defaultRanking; }
  catch { return defaultRanking; }
}

export function useAccountRanking(owner: string | undefined) {
  return decode(useSyncExternalStore(subscribe, () => owner ? snapshot(owner) : null, empty));
}

export function readBrowserRanking(owner: string | undefined) {
  try { return owner ? decode(snapshot(owner)) : readWorkspace(localStorage).ranking ?? defaultRanking; }
  catch { return defaultRanking; }
}

export function updateAccountRanking(owner: string, apply: (current: RankingPreferences) => RankingPreferences) {
  try {
    const next = readRanking(catalogue, apply(readBrowserRanking(owner)));
    if (next.enabled) localStorage.setItem(accountRankingKey(owner), JSON.stringify(next));
    else localStorage.removeItem(accountRankingKey(owner));
    window.dispatchEvent(new Event(changed));
    return true;
  } catch { return false; }
}
