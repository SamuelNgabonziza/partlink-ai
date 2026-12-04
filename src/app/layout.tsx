import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { siteOrigin } from "./seo";
import "./globals.css";
import "./design.css";

const restoreAppearance = 'try{var t=localStorage.getItem("partlink.appearance");if(t==="light"||t==="dark")document.documentElement.dataset.appearance=t}catch{}';

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: "PartLink AI | Repair workspace",
  description: "A local workspace for device identification, compatibility and repair estimates.",
  robots: { index: false, follow: false },
  icons: { icon: "/brand/favicon.svg", apple: "/brand/app-192.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8FAFC" },
    { media: "(prefers-color-scheme: dark)", color: "#0A1727" },
  ],
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: restoreAppearance }} /></head>
    <body>{children}</body>
  </html>;
}
