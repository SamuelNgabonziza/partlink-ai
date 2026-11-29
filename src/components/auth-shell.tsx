import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Cpu } from "lucide-react";
import { Brand } from "./brand";
import { AuthAppearance } from "./auth-form";
import "../app/auth.css";

export function AuthShell({ title, description, children, workspace = false }: {
  title: string; description: string; children: ReactNode; workspace?: boolean;
}) {
  return <div className="auth-layout">
    <a className="auth-skip" href="#auth-main">Skip to content</a>
    <header className="auth-header">
      <Link href="/about" prefetch={false} aria-label="PartLink AI product home"><Brand /></Link>
      <AuthAppearance />
    </header>
    <main className="auth-main" id="auth-main" tabIndex={-1}>
      <aside className="auth-story">
        <Cpu size={36} strokeWidth={1.45} aria-hidden />
        <p className="auth-story-title">Identify.<br />Verify.<br />Source.<br />Repair.</p>
        <p>Identify devices, check compatibility and organize repairs in one workspace.</p>
      </aside>
      <div className="auth-card">
        <Link className="auth-back" href="/" prefetch={false}><ArrowLeft size={16} aria-hidden />
          {workspace ? "Open workspace" : "Continue to workspace"}
        </Link>
        <h1>{title}</h1>
        <p className="auth-description">{description}</p>
        {children}
      </div>
    </main>

  </div>;
}
