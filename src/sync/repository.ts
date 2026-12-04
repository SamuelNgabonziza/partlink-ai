import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../database/database.generated";
import { calculateQuote, parseMoney, parseQuantity } from "../workflow/quotation";
import { buildEnquiry, evaluateDemoFit } from "../workflow/repair";
import { isKind, object, readPayload, recordKey } from "./contracts";
import type { CloudRecord, JobPayload, Operation, Quotation, Result, StoredJobPayload } from "./contracts";

const pageSize = 24;
const columns = "kind,record_id,revision,payload,updated_at";

export class SupabaseWorkspaceRepository {
  private readonly client: SupabaseClient<Database>;
  private readonly owner: string;

  constructor(client: SupabaseClient<Database>, owner: string) {
    this.client = client;
    this.owner = owner;
  }

  async list(cursor: string | null) {
    let query = this.client.from("workspace_records").select(columns).eq("owner_id", this.owner)
      .not("payload", "is", null).order("kind").order("record_id").limit(pageSize + 1);
    if (cursor) {
      const [kind, id, extra] = cursor.split("/");
      if (!isKind(kind) || !recordKey(id) || extra !== undefined) throw new Error("Invalid workspace page.");
      query = query.or("kind.gt." + kind + ",and(kind.eq." + kind + ",record_id.gt." + id + ")");
    }
    const { data, error } = await query;
    if (error) throw error;
    // A malformed or incompatible record should not prevent access to the rest of the account.
    const items: CloudRecord[] = [];
    let unavailable = 0;
    const page = data.slice(0, pageSize);
    for (const row of page) {
      try { items.push(decodeRecord(row)); } catch { unavailable++; }
    }
    const last = page.at(-1);
    return { items, unavailable, next: data.length > pageSize && last ? last.kind + "/" + last.record_id : null };
  }

  async write(operation: Operation): Promise<Result> {
    const { kind, id, base, operationId, payload } = operation;
    const dataToStore = payload && "job" in payload ? enrich(payload) : payload;
    const { data, error } = await this.client.rpc("sync_workspace_record", {
      account: this.owner, record_kind: kind, record_key: id, base_revision: base,
      operation_id: operationId, workspace_payload: dataToStore as Json,
    });
    if (error) throw error;
    if (!object(data) || (data.status !== "saved" && data.status !== "conflict")) throw new Error("Invalid cloud response.");
    return { status: data.status, record: data.record ? decodeRecord(data.record) : null };
  }
}

function decodeRecord(data: unknown): CloudRecord {
  if (!object(data) || !isKind(data.kind) || !recordKey(data.record_id) ||
      typeof data.revision !== "number" || !Number.isInteger(data.revision) || data.revision < 1 ||
      typeof data.updated_at !== "string") throw new Error("Invalid cloud record.");
  const payload = data.payload === null ? null : readPayload(data.kind, data.record_id, data.payload);
  return {
    kind: data.kind, record_id: data.record_id, revision: data.revision, updated_at: data.updated_at,
    payload: payload && "job" in payload ? restoreJob(payload) : payload,
  };
}

function restoreJob(payload: JobPayload): StoredJobPayload {
  const record = enrich(payload);
  if (record.hadEnquiry) record.job.draft.enquiry = buildEnquiry(record.job.draft);
  return record;
}

function enrich(payload: JobPayload): StoredJobPayload {
  const { draft } = payload.job;
  const fit = payload.assessed ? evaluateDemoFit(draft) : null;
  const evidence = fit?.evidence.flatMap(item => item.citations.map(citation => ({ source: citation.source.id, locator: citation.locator }))) ?? [];
  const references = [...new Map(evidence.map(item => [JSON.stringify(item), item])).values()];
  return {
    ...payload,
    assessment: fit ? { catalogue: fit.revisionId, verdict: fit.verdict, evidence: references, provenance: "synthetic" } : null,
    quotation: quotation(draft),
  };
}

function quotation(draft: JobPayload["job"]["draft"]): Quotation | null {
  if (Object.values(draft.quote).some(value => value === "")) return null;
  try {
    const { quote, currency } = draft;
    const quantity = parseQuantity(draft.quantity);
    const result = calculateQuote(quote, quantity, currency);
    const money = (amount: string) => parseMoney(amount, currency);
    return {
      quantity, currency,
      lines: [
        { kind: "part", quantity, costTotalMinor: money(quote.unitCost) * quantity, chargeTotalMinor: money(quote.partsCharge) },
        { kind: "shipping", quantity: 1, costTotalMinor: money(quote.transport), chargeTotalMinor: 0 },
        { kind: "labour", quantity: 1, costTotalMinor: money(quote.labourCost), chargeTotalMinor: money(quote.labourCharge) },
        { kind: "other", quantity: 1, costTotalMinor: money(quote.additional), chargeTotalMinor: 0 },
      ],
      totals: { costMinor: result.cost, revenueMinor: result.revenue, profitMinor: result.profit },
    };
  } catch { return null; }
}
