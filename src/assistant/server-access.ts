import "server-only";

import { accountProfile, serverAuth, verifiedUser } from "../auth/server";
import { localImportIntelligence } from "../catalogue/import-intelligence";
import { getPrivatePartSummary, listPrivateParts } from "../database/private-catalogue";
import { readReplies, readRequest, readRequests, readReviewedContext } from "../database/reverse-sourcing";
import type { AccountReads } from "./services";

export async function verifyAssistantAccount(expected: string, signal: AbortSignal): Promise<AccountReads | null> {
  const auth = await serverAuth(true);
  if (!auth) return null;
  const { user, unavailable } = await verifiedUser(auth);
  signal.throwIfAborted();
  if (unavailable) throw new Error("Account verification unavailable");
  if (!user || user.is_anonymous || user.id !== expected) return null;
  const profile = await accountProfile(auth.client, user);
  signal.throwIfAborted();
  if (!profile?.profile) return null;
  const technician = profile.roles.includes("technician");
  const supplier = profile.roles.includes("supplier") && Boolean(profile.supplierProfile);
  // User's preferred name from profile display_name, falling back to a generic label.
  const name = profile.profile.display_name?.trim() || "Friend";
  // User's role experience (consumer / technician / supplier).
  let role: AccountReads["role"] = "consumer";
  if (profile.roles.includes("technician")) role = "technician";
  else if (profile.roles.includes("supplier")) role = "supplier";
  const partCache = new Map<string, ReturnType<typeof getPrivatePartSummary>>();
  let reviewed: ReturnType<typeof readReviewedContext> | undefined;
  const readApproved = (deadline: AbortSignal) => reviewed ??= readReviewedContext(auth.supabaseOrigin, { training: false }, deadline);
  return {
    name,
    role,
    canCreateRequest: technician,
    async search(query, deadline) {
      const first = await listPrivateParts(auth.client, user.id, null, deadline);
      const second = first.next ? (await listPrivateParts(auth.client, user.id, first.next, deadline)).items : [];
      return localImportIntelligence.search([...first.items, ...second], query).slice(0, 6).map(match => match.part);
    },
    part(id, deadline) {
      const current = partCache.get(id);
      if (current) return current;
      const pending = getPrivatePartSummary(auth.client, user.id, id, deadline);
      partCache.set(id, pending);
      return pending;
    },
    reviewed: readApproved,
    async requests(deadline) {
      if (!technician && !supplier) return [];
      return (await readRequests(auth.client, deadline)).filter(request => request.owner_id === user.id ? technician : supplier);
    },
    async request(id, deadline) {
      if (!technician && !supplier) return null;
      const request = await readRequest(auth.client, id, deadline);
      if (!request || (request.owner_id === user.id ? !technician : !supplier)) return null;
      // The same session-bound database client enforces current invitations and per-supplier offer visibility.
      const [offers, evidence] = await Promise.all([readReplies(auth.client, request.id, deadline),
        request.training ? readReviewedContext(auth.supabaseOrigin, request, deadline) : readApproved(deadline)]);
      return { request, offers, reviewed: evidence };
    },
  };
}
