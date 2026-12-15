"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Command = { label: string; keywords?: string } & ({ run: () => void } | { href: string });

export function WorkspaceCommands({ commands }: { commands: readonly Command[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const matches = commands.filter(command => [command.label, command.keywords].join(" ").toLowerCase().includes(search));

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "k" ||
        dialog.current?.open || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      dialog.current?.showModal();
      field.current?.focus();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  return <>
    <div className="command-control">
      <button type="button" className="button secondary command-trigger" aria-label="Find an action"
        aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={() => {
          dialog.current?.showModal();
          field.current?.focus();
        }}><Search size={16} aria-hidden /><span>Find an action</span></button>
      <kbd aria-hidden>Ctrl K</kbd>
    </div>
    <dialog className="panel command-dialog" ref={dialog} aria-labelledby="workspace-command-title" onClose={() => setQuery("")}
      onKeyDown={event => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        // The search input otherwise consumes the first Escape to clear its text.
        event.preventDefault();
        event.currentTarget.close();
      }}>
      <div className="section-heading">
        <h2 id="workspace-command-title">Workspace actions</h2>
        <button type="button" className="button quiet" aria-label="Close workspace actions" onClick={() => dialog.current?.close()}><X size={18} aria-hidden /></button>
      </div>
      <label>Find an action<input ref={field} type="search" maxLength={120} value={query} onChange={event => setQuery(event.target.value)} /></label>
      {matches.length > 0 ? <ul className="item-list command-list">{matches.map(command => <li key={command.label}>
        {"href" in command ? <Link className="button secondary" prefetch={false} href={command.href} onNavigate={() => dialog.current?.close()}>{command.label}</Link> :
          <button type="button" className="button secondary" onClick={() => { dialog.current?.close(); command.run(); }}>{command.label}</button>}
      </li>)}</ul> : <p className="empty">No actions match this search.</p>}
    </dialog>
  </>;
}
