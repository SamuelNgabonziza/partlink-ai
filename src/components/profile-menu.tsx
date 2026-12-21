"use client";

import Link from "next/link";
import { ChevronDown, CircleUserRound } from "lucide-react";
import { useRef } from "react";
import { signOut } from "../auth/actions";
import type { WorkspaceIdentity } from "../auth/workspace-identity";
import { AuthForm } from "./auth-form";

export function ProfileMenu({ identity, avatar = false }: { identity: WorkspaceIdentity; avatar?: boolean }) {
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  function close() {
    if (details.current) details.current.open = false;
  }

  return <details className="profile-menu" ref={details} onKeyDown={event => {
    if (event.key === "Escape" && details.current?.open) {
      close();
      trigger.current?.focus();
    }
  }} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
  }}>
    <summary ref={trigger} aria-label={"Account menu for " + identity.name}>
      {avatar ? <span className="profile-initial" aria-hidden>{Array.from(identity.name.trim())[0]?.toUpperCase() ?? "P"}</span> : <CircleUserRound size={18} aria-hidden />}<span>{identity.name}</span><ChevronDown size={14} aria-hidden />
    </summary>
    <div className="profile-popover">
      <div className="profile-details"><strong>{identity.name}</strong>
        {identity.accountType && <small>{identity.accountType}</small>}
      </div>
      <a href="/account/workspace#overview" onClick={close}>Workspace</a>
      <a href="/account/workspace#history" onClick={close}>History</a>
      <Link href="/account/catalogue" prefetch={false} onClick={close}>CatalogAI</Link>
      <Link href="/assistant" prefetch={false} onClick={close}>PartLink AI</Link>
      <Link href="/account/sourcing" prefetch={false} onClick={close}>PartRadar requests</Link>
      <Link href="/account#profile" prefetch={false} onClick={close}>Account settings</Link>
      <a href="/account/workspace#settings" onClick={close}>Settings</a>
      <Link href="/guest" prefetch={false} onClick={close}>Guest workspace</Link>
      <AuthForm sessionChange action={signOut} submit="Sign out" pending="Signing out…" secondary />
    </div>
  </details>;
}
