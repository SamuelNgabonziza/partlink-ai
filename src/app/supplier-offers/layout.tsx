import type { ReactNode } from "react";
import "./marketplace.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Supplier marketplace | PartLink AI", robots: { index: false, follow: false },
  referrer: "no-referrer" as const };

export default function MarketplaceLayout({ children }: { children: ReactNode }) { return children; }
