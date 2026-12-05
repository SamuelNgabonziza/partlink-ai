"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { localImportIntelligence } from "../catalogue/import-intelligence";
import { readPrivateCatalogue } from "../catalogue/private-reader";
import { PrivatePartMatches } from "./private-part-matches";
import { Empty, Panel } from "./ui";

type CatalogueRead = Awaited<ReturnType<typeof readPrivateCatalogue>>;

export function PrivateVisionMatches({ owner, query, source }: { owner: string; query: string; source: "typed" | "ocr" }) {
  const [data, setData] = useState<CatalogueRead | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void readPrivateCatalogue(owner, controller.signal).then(setData)
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [owner]);
  const matches = data ? localImportIntelligence.search(data.items, query, source) : [];
  return <Panel title="PartVision · Private catalogue" description="Imported matches are candidates. PartGraph checks separately reviewed evidence.">
    {failed ? <Empty>Your private catalogue is unavailable.</Empty> : !data ? <p role="status">Checking your private catalogue…</p> :
      matches.length ? <PrivatePartMatches parts={matches.map(({ part, reason }) => ({ ...part, reason }))} /> :
        <Empty>No reviewed records match this search.</Empty>}
    {data?.limited && <p className="hint">This lookup searched the first 2,000 reviewed records.</p>}
    <Link href="/account/catalogue" prefetch={false}>Open CatalogAI</Link>
  </Panel>;
}
