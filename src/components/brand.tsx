export function Brand({ sidebar = false }: { sidebar?: boolean }) {
  return <span className={sidebar ? "identity identity-inverse" : "identity"} translate="no">
    {/* The small SVG already scales without image processing or a client image runtime. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/brand/symbol.svg" width={40} height={40} alt="" />
    <span>PartLink <b>AI</b>{sidebar && <small>Technician workspace</small>}</span>
  </span>;
}
