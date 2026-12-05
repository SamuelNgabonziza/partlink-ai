import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function Panel({ title, description, icon: Icon, className, children }: {
  title: string; description?: string; icon?: LucideIcon; className?: string; children: ReactNode;
}) {
  return <section aria-label={title} className={className ? "panel " + className : "panel"}>
    <div className="panel-head">{Icon && <span className="panel-icon"><Icon size={19} aria-hidden /></span>}
      <div><h2>{title}</h2>{description && <p>{description}</p>}</div></div>
    {children}
  </section>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Feedback({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={error ? "feedback error" : "feedback"} role={error ? "alert" : "status"}>{children}</div>;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "This action could not be completed.";
}
