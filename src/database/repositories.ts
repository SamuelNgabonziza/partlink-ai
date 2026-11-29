
import type { CompatibilityQuery, CompatibilityResult } from "../compatibility/engine.ts";
import type { Tables, TablesInsert } from "./database.generated.ts";

export type AccountRole = "consumer" | "technician" | "supplier";
export type RepairStatus = "draft" | "in-progress" | "completed" | "cancelled";

export type RepairJobRow = Omit<Tables<"repair_jobs">, "status"> & { status: RepairStatus };
export type SourcingRequestRow = Tables<"sourcing_requests">;

type OfferRow = Tables<"supplier_offers">;
type OfferFields = Omit<OfferRow, "origin" | "manual_source" | "supplier_id" | "simulated">;
export type SupplierOfferRow = OfferFields & (
  | { origin: "manual"; manual_source: string; supplier_id: null; simulated: boolean }
  | { origin: "authenticated-supplier"; manual_source: null; supplier_id: string; simulated: false }
);

export type ManualOfferInput = Pick<TablesInsert<"supplier_offers">,
  "id" | "request_id" | "condition" | "unit_price_minor" | "currency" | "quantity" | "observed_at" | "expires_at"
> & { manual_source: string; simulated?: boolean };

export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export interface PageRequest {
  readonly cursor?: string;
  readonly limit?: number;
  readonly signal?: AbortSignal;
}

/** Future adapters use a verified session for the actor. Database grants and RLS enforce it. */
export interface AccountRepository {
  getOwnProfile(signal?: AbortSignal): Promise<Tables<"profiles"> | null>;
  listOwnRoles(signal?: AbortSignal): Promise<readonly AccountRole[]>;
  saveOwnPreferences(values: Pick<TablesInsert<"user_preferences">, "currency" | "preferred_component" | "history_opt_in">):
    Promise<Tables<"user_preferences">>;
}

export interface RepairRepository {
  listOwnJobs(page?: PageRequest): Promise<Page<RepairJobRow>>;
  createDraft(job: Pick<TablesInsert<"repair_jobs">, "id" | "title" | "saved">): Promise<RepairJobRow>;
  listJobQuotations(jobId: string, page?: PageRequest): Promise<Page<Tables<"repair_quotations">>>;
  listSavedDevices(page?: PageRequest): Promise<Page<Tables<"saved_devices">>>;
}

/** Owned assessment writes belong to the trusted evaluator, which computes its own verdict. */
export interface AssessmentWriter {
  evaluateAndRecord(identificationId: string, query: CompatibilityQuery): Promise<CompatibilityResult>;
}

export interface SourcingRepository {
  listRequests(page?: PageRequest): Promise<Page<SourcingRequestRow>>;
  listOffers(requestId: string, page?: PageRequest): Promise<Page<SupplierOfferRow>>;
  recordManualOffer(input: ManualOfferInput): Promise<SupplierOfferRow>;
}
