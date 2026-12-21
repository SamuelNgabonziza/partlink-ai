"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { Clock3, FileText, House, Menu, Package, Search, Settings, Sparkles, Store, Wrench, X } from "lucide-react";
import { Brand } from "./brand";

const destinations = [
  { label: "Home", href: "/home", icon: House },
  { label: "PartLink AI", href: "/assistant", icon: Sparkles },
  { label: "Marketplace", href: "/supplier-offers", icon: Store },
  { label: "Repair workspace", href: "/account/workspace#repair/identify", icon: Wrench },
  { label: "Quotations", href: "/account/quotations", icon: FileText },
  { label: "Orders", href: "/account/orders", icon: Package },
  { label: "History", href: "/account/workspace#history", icon: Clock3 },
  { label: "Settings", href: "/account", icon: Settings },
] as const;

export function ApplicationNavigation({ supplier }: { supplier: boolean }) {
  const pathname = usePathname();
  const [hash, setHash] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const sync = () => setHash(window.location.hash);
    const frame = requestAnimationFrame(sync);
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    window.addEventListener("partlink-workspace-navigation", sync);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("hashchange", sync); window.removeEventListener("popstate", sync); window.removeEventListener("partlink-workspace-navigation", sync); };
  }, [pathname]);
  return <>
    <aside className="application-sidebar"><SidebarLinks pathname={pathname} hash={hash} supplier={supplier} /></aside>
    <button type="button" className="button quiet application-menu" onClick={() => dialog.current?.showModal()} aria-label="Open application navigation"><Menu aria-hidden size={23} /></button>
    <dialog ref={dialog} className="application-drawer" aria-label="Application navigation" onClick={event => {
      if (event.target === event.currentTarget) dialog.current?.close();
    }}>
      <div className="application-sidebar"><button type="button" className="button quiet application-drawer-close" onClick={() => dialog.current?.close()} aria-label="Close application navigation"><X size={22} aria-hidden /></button>
      <SidebarLinks pathname={pathname} hash={hash} supplier={supplier} close={() => dialog.current?.close()} /></div>
    </dialog>
  </>;
}

function SidebarLinks({ pathname, hash, supplier, close }: { pathname: string; hash: string; supplier: boolean; close?: () => void }) {
  const links = [...destinations, ...(supplier ? [{ label: "Supplier workspace", href: "/account/supplier/inventory", icon: Search }] : [])];
    return <><Link href="/home" className="application-logo" prefetch={false} onClick={() => close?.()} aria-label="PartLink AI Home"><Brand sidebar /></Link>
      <nav aria-label="Application navigation">{links.map(({ href, label, icon: Icon }) => {
        const active = href === "/account/workspace#history" ? pathname === "/account/workspace" && hash === "#history" :
          href === "/account/workspace#repair/identify" ? pathname === "/account/workspace" && hash !== "#history" :
          href === "/account" ? pathname === href :
          pathname === href || pathname.startsWith(href + "/");
        const body = <><Icon size={21} aria-hidden /><span>{label}</span></>;
        return href.includes("#") ? <a href={href} key={href} aria-current={active ? "page" : undefined} onClick={() => close?.()}>{body}</a> :
          <Link href={href} key={href} aria-current={active ? "page" : undefined} onClick={() => close?.()} prefetch={false}>{body}</Link>;
      })}</nav></>;
}
