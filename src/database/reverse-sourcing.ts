import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.generated";
import { assistantTrainingFixturesEnabled } from "../assistant/training";
import { createCatalogueRepository } from "./catalogue";
import { listPrivateParts } from "./private-catalogue";
import type { PrivatePartSummary } from "../catalogue/import-contract";
import { demoCatalogue } from "../../data/catalogue/demo.v1";
import { demoEvidenceDate } from "../workflow/repair";
import { rankSourcingOffers, sourcingHistoryEntries } from "../workflow/reverse-sourcing";
import type { ComponentRequest, SourcingCommand, SourcingHistoryEntry } from "../workflow/reverse-sourcing";

type SourcingClient = SupabaseClient<Database>;

export async function readRequests(client: SourcingClient, signal?: AbortSignal) {
  let query = client.from("sourcing_requests").select("*").eq("collaboration", true)
    .order("updated_at", { ascending: false }).limit(60);
  if (!assistantTrainingFixturesEnabled()) query = query.eq("training", false);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw new Error("Sourcing requests could not be loaded.");
  return data;
}

export async function readRequest(client: SourcingClient, id: string, signal?: AbortSignal) {
  let query = client.from("sourcing_requests").select("*").eq("collaboration", true).eq("id", id);
  if (!assistantTrainingFixturesEnabled()) query = query.eq("training", false);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error("Unable to load this request.");
  return data;
}

export async function readReplies(client: SourcingClient, id: string, signal?: AbortSignal) {
  let query = client.from("supplier_offers").select("*").eq("request_id", id);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw new Error("Supplier offers could not be loaded.");
  return data.filter(offer => offer.offered_part);
}

export async function readInvitations(client: SourcingClient, id: string) {
  const { data, error } = await client.from("sourcing_participants").select("supplier_id").eq("request_id", id);
  if (error) throw new Error("Invitations could not be loaded.");
  return data;
}

export async function readSourcingHistory(client: SourcingClient, owner: string): Promise<SourcingHistoryEntry[]> {
  const offers = await client.from("supplier_offers").select("request_id,offered_part,unit_price_minor,transport_minor,currency")
    .eq("owner_id", owner).eq("response", "accepted").order("updated_at", { ascending: false }).limit(30);
  if (offers.error) throw new Error("Accepted sourcing estimates could not be loaded.");
  if (!offers.data.length) return [];
  const requests = await client.from("sourcing_requests").select("id,device_model,training,quantity")
    .eq("owner_id", owner).eq("collaboration", true).eq("status", "closed").in("id", offers.data.map(offer => offer.request_id));
  if (requests.error) throw new Error("Sourcing History could not be loaded.");
  return sourcingHistoryEntries(offers.data, requests.data.filter(row => !row.training || assistantTrainingFixturesEnabled()));
}

export async function readReviewedContext(origin: string, request: Pick<ComponentRequest, "training">, signal?: AbortSignal) {
  if (request.training) return assistantTrainingFixturesEnabled() ? { catalogue: demoCatalogue, date: demoEvidenceDate } : undefined;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key) return;
  const release = await createCatalogueRepository(origin, key).getCurrent(signal);
  if (release.status === "ready") return { catalogue: release.catalogue, date: new Date().toISOString().slice(0, 10) };
}

export async function readSupplierCatalogue(client: SourcingClient, supplier: string) {
  const parts: PrivatePartSummary[] = [];
  let cursor: string | null = null;
  do {
    const { items, next } = await listPrivateParts(client, supplier, cursor);
    parts.push(...items);
    cursor = next;
  } while (cursor && parts.length < 2000);
  return parts;
}

export async function executeSourcingCommand(client: SourcingClient, origin: string, command: SourcingCommand, request: ComponentRequest | null) {
  if (command.action === "accept") {
    if (!request) throw new Error("This request is unavailable.");
    const reviewed = await readReviewedContext(origin, request);
    const offers = await readReplies(client, request.id);
    const selected = rankSourcingOffers(request, offers, reviewed).find(row => row.offer.id === command.offerId);
    if (!selected?.canChoose || selected.offer.updated_at !== command.version) {
      throw new Error("This offer changed or is unsuitable. Refresh and review the evidence before selecting a replacement.");
    }
  }
  const { data, error } = await client.rpc("manage_sourcing", { command });
  if (error) {
    if (error.code === "42501") throw new Error("This sourcing action is unavailable for your account or invitation.");
    if (["23514", "23502", "22P02", "22007"].includes(error.code)) throw new Error("The information or request status changed. Refresh and review the sourcing details.");
    throw new Error("The sourcing action could not be saved. Please try again.");
  }
  return data;
}
