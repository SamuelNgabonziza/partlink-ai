import { ArrowRight, Focus, GitFork, Layers3, Radar, Wrench } from "lucide-react";

const modules = [
  { id: "vision", name: "PartVision", Icon: Focus, tone: "teal", description: "Search the catalogue or read a device label." },
  { id: "graph", name: "PartGraph", Icon: GitFork, tone: "blue", description: "Check documented fit and review the evidence." },
  { id: "radar", name: "PartRadar", Icon: Radar, tone: "violet", description: "Draft supplier enquiries and compare replies." },
  { id: "iq", name: "RepairIQ", Icon: Wrench, tone: "cyan", description: "Calculate repair costs, quotes and margins." },
  { id: "adapt", name: "PartAdapt", Icon: Layers3, tone: "indigo", description: "Find recent devices and saved jobs on this browser." },
] as const;

export type ModuleId = typeof modules[number]["id"];

export function ModuleCards({ onOpen }: { onOpen?: (id: ModuleId) => void }) {
  return <ul className="module-grid" aria-label="PartLink modules">
    {modules.map(({ id, name, Icon, tone, description }) => {
      const contents = <>
        <div className="module-top"><span className={"module-icon " + tone}><Icon size={22} aria-hidden /></span>
          <Icon className="module-motif" size={52} aria-hidden /></div>
        <strong>{name}</strong><span>{description}</span>
        {onOpen && <ArrowRight className="module-arrow" size={18} aria-hidden />}
      </>;
      return <li key={id}>{onOpen
        ? <button type="button" className="module-card" onClick={() => onOpen(id)}>{contents}</button>
        : <article className="module-card">{contents}</article>}</li>;
    })}
  </ul>;
}
