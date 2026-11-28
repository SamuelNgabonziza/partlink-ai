"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

const key = "partlink.appearance";
type Appearance = "system" | "light" | "dark";
const modes = [
  { value: "system", label: "System", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
] as const;

function readAppearance(): Appearance {
  const value = document.documentElement.dataset.appearance;
  return value === "light" || value === "dark" ? value : "system";
}

function subscribe(callback: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key !== key && event.key !== null) return;
    const mode = event.newValue;
    if (mode === "light" || mode === "dark") document.documentElement.dataset.appearance = mode;
    else delete document.documentElement.dataset.appearance;
    callback();
  }
  window.addEventListener("partlink:appearance", callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("partlink:appearance", callback);
    window.removeEventListener("storage", onStorage);
  };
}

export function setAppearance(mode: Appearance): boolean {
  if (mode === "system") delete document.documentElement.dataset.appearance;
  else document.documentElement.dataset.appearance = mode;
  window.dispatchEvent(new Event("partlink:appearance"));
  try {
    if (mode === "system") window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, mode);
    return true;
  } catch {
    return false;
  }
}

export function AppearancePicker({ onSave }: { onSave: (persisted: boolean) => void }) {
  const selection = useSyncExternalStore(subscribe, readAppearance, (): Appearance => "system");
  return <fieldset className="appearance-picker">
    <legend className="sr-only">Appearance preference</legend>
    {modes.map(({ value, label, Icon }) => <label key={value}>
      <input type="radio" name="appearance" value={value} checked={selection === value}
        onChange={() => onSave(setAppearance(value))} />
      <span><Icon size={18} aria-hidden />{label}</span>
    </label>)}
  </fieldset>;
}

export function AppearanceToggle() {
  return <button type="button" className="icon-button tip" aria-label="Toggle light and dark appearance"
    data-tooltip="Toggle appearance" onClick={() => {
      const current = readAppearance();
      const dark = current === "dark" || (current === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      setAppearance(dark ? "light" : "dark");
    }}><Moon size={18} aria-hidden /></button>;
}
