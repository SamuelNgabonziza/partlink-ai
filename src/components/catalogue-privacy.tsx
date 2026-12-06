"use client";

import { useEffect, useState, type ReactNode } from "react";
import { sessionBoundary } from "../auth/session-boundary";

export function CataloguePrivacy({ owner, children }: { owner: string; children: ReactNode }) {
  const [locked, lock] = useState(false);
  useEffect(() => {
    const clear = () => lock(true);
    const boundary = (next: unknown) => { if (next !== "owner-" + owner) clear(); };
    const storage = (event: StorageEvent) => {
      if (event.key === sessionBoundary || event.key === null) boundary(event.newValue);
    };
    const hide = () => { document.documentElement.dataset.catalogueHidden = "true"; };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    const visible = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const result = await fetch("/api/account/sync?session=1", {
          cache: "no-store", headers: { "X-PartLink-Account": owner },
        });
        if (result.status === 401) clear();
      } catch { /* API requests always verify the account. */ }
    };
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(sessionBoundary);
      channel.onmessage = event => boundary(event.data);
    } catch { /* Storage events also signal changes. */ }
    window.addEventListener("storage", storage);
    window.addEventListener(sessionBoundary, clear);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", visible);
    return () => {
      channel?.close();
      window.removeEventListener("storage", storage);
      window.removeEventListener(sessionBoundary, clear);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", visible);
      delete document.documentElement.dataset.catalogueHidden;
    };
  }, [owner]);
  return locked ? <div><p role="status">Your session changed.</p>
    <button type="button" className="button secondary" onClick={() => window.location.reload()}>Reload this page</button></div> :
    <div className="catalogue-private">{children}</div>;
}
