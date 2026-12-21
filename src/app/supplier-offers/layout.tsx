import { ApplicationFrame } from "../../components/application-frame";
import type { ReactNode } from "react";
import "./marketplace.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Supplier marketplace | PartLink AI", robots: { index: false, follow: false },
  referrer: "no-referrer" as const };

export default function MarketplaceLayout({ children }: { children: ReactNode }) { return <ApplicationFrame label="Marketplace">{children}</ApplicationFrame>; }
