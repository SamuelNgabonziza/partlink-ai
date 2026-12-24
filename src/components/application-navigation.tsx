"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { Boxes, Clock3, Database, FileText, House, Menu, Package, Radar, Settings, Sparkles, Store, Wrench, X } from "lucide-react";
import { Feedback } from "./ui";
import { Brand } from "./brand";

export type NavRole = "consumer" | "technician" | "supplier";

const consumerLinks = [
  { label: "Home", href: "/home", icon: House },
  { label: "PartLink AI", href: "/assistant", icon: Sparkles },
  { label: "Marketplace", href: "/supplier-offers", icon: Store },
  { label: "Quotations", href: "/account/quotations", icon: FileText },
  { label: "Orders", href: "/account/orders", icon: Package },
  { label: "Settings", href: "/account", icon: Settings },
] as const;

const technicianLinks = [
  { label: "Home", href: "/home", icon: House },
  { label: "PartLink AI", href: "/assistant", icon: Sparkles },
  { label: "Repair workspace", href: "/account/workspace#repair/identify", icon: Wrench },
  { label: "Private catalogue", href: "/account/catalogue", icon: Database },
  { label: "Sourcing requests", href: "/account/sourcing", icon: Radar },
  { label: "Marketplace", href: "/supplier-offers", icon: Store },
  { label: "Quotations", href: "/account/quotations", icon: FileText },
  { label: "History", href: "/account/workspace#history", icon: Clock3 },
  { label: "Settings", href: "/account", icon: Settings },
] as const;

const supplierLinks = [
  { label: "Home", href: "/home", icon: House },
  { label: "PartLink AI", href: "/assistant", icon: Sparkles },
  { label: "Supplier workspace", href: "/account/supplier/inventory", icon: Boxes },
  { label: "Marketplace", href: "/supplier-offers", icon: Store },
  { label: "Quotations", href: "/account/quotations", icon: FileText },
  { label: "Orders", href: "/account/orders", icon: Package },
  { label: "Settings", href: "/account", icon: Settings },
] as const;

const destinations = [...technicianLinks, ...supplierLinks];

const accountSections = [
  { path: "/account/supplier", label: "Supplier workspace" },
  { path: "/account/catalogue", label: "Private catalogue" },
  { path: "/account/sourcing", label: "Sourcing requests" },
];

function useWorkspaceLocation() {
  const pathname = usePathname();
  const [hash, setHash] = useState("");
  useEffect(() => {
    const sync = () => setHash(window.location.hash);
    const frame = requestAnimationFrame(sync);
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    window.addEventListener("partlink-workspace-navigation", sync);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("hashchange", sync); window.removeEventListener("popstate", sync); window.removeEventListener("partlink-workspace-navigation", sync); };
  }, [pathname]);
  return { pathname, hash };
}

export function ApplicationLocation({ label }: { label: string | undefined }) {
  const { pathname, hash } = useWorkspaceLocation();
  const title = pathname === "/account/workspace" && hash === "#settings" ? "Repair settings" :
    accountSections.find(section => pathname === section.path || pathname.startsWith(section.path + "/"))?.label ??
    destinations.find(item => activeDestination(item.href, pathname, hash))?.label ?? "Workspace";
  return <span>{label ?? title}</span>;
}

export function ApplicationNavigation({ supplier, role }: { supplier: boolean; role?: NavRole }) {
  const { pathname, hash } = useWorkspaceLocation();
  const dialog = useRef<HTMLDialogElement>(null);
  const effectiveRole: NavRole = role ?? (supplier ? "supplier" : "consumer");
  return <>
    <aside className="application-sidebar"><SidebarLinks pathname={pathname} hash={hash} role={effectiveRole} /></aside>
    <button type="button" className="button quiet application-menu" onClick={() => dialog.current?.showModal()} aria-label="Open application navigation"><Menu aria-hidden size={23} /></button>
    <dialog ref={dialog} className="application-drawer" aria-label="Application navigation" onClick={event => {
      if (event.target === event.currentTarget) dialog.current?.close();
    }}>
      <div className="application-sidebar"><button type="button" className="button quiet application-drawer-close" onClick={() => dialog.current?.close()} aria-label="Close application navigation"><X size={22} aria-hidden /></button>
      <SidebarLinks pathname={pathname} hash={hash} role={effectiveRole} close={() => dialog.current?.close()} /></div>
    </dialog>
  </>;
}

function SidebarLinks({ pathname, hash, role, close }: { pathname: string; hash: string; role: NavRole; close?: () => void }) {
  const links = role === "supplier" ? supplierLinks : role === "technician" ? technicianLinks : consumerLinks;
    return <><Link href="/home" className="application-logo" prefetch={false} onClick={() => close?.()} aria-label="PartLink AI Home"><Brand sidebar /></Link>
      <nav aria-label="Application navigation">{links.map(({ href, label, icon: Icon }) => {
        const active = activeDestination(href, pathname, hash);
        const body = <><Icon size={21} aria-hidden /><span>{label}</span></>;
        return href.includes("#") ? <a href={href} key={href} aria-current={active ? "page" : undefined} onClick={() => close?.()}>{body}</a> :
          <Link href={href} key={href} aria-current={active ? "page" : undefined} onClick={() => close?.()} prefetch={false}>{body}</Link>;
      })}</nav></>;
}

function activeDestination(href: string, pathname: string, hash: string) {
  if (href === "/account/workspace#history") return pathname === "/account/workspace" && hash === "#history";
  if (href === "/account/workspace#repair/identify") return pathname === "/account/workspace" && hash !== "#history" && hash !== "#settings";
  if (href === "/account") return pathname === href || (pathname === "/account/workspace" && hash === "#settings");
  if (href === "/account/supplier/inventory") return pathname === "/account/supplier" || pathname.startsWith("/account/supplier/");
  return pathname === href || pathname.startsWith(href + "/");
}

export function ProfileReturnNotice() {
  const pathname = usePathname();
  const status = useSearchParams().get("status");
  if (status !== "profile-saved" || pathname === "/home" || pathname === "/account/workspace") return null;
  return <div className="application-notice"><Feedback>Profile saved.</Feedback></div>;
}
