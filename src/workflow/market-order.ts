import type { CommercialTerms } from "./commercial-quotation.ts";

export function orderWindowClosed(validUntil: string, now = Date.now()) {
  return Date.parse(validUntil) <= now;
}

export const orderPath = "/account/orders";
export const orderStates = {
  pending: "Pending supplier confirmation", confirmed: "Confirmed", preparing: "Preparing", ready: "Ready for collection",
  dispatched: "Dispatched", collected: "Collection recorded", delivered: "Receipt confirmed", completed: "Completed",
  cancelled: "Cancelled", rejected: "Rejected", expired: "Expired",
} as const;
export const orderActions = {
  confirm: "Confirm order", prepare: "Start preparing", ready: "Mark ready for collection", dispatch: "Record dispatch",
  collect: "Record collection handover", receive: "Confirm receipt", complete: "Complete order", cancel: "Cancel order",
  reject: "Reject order", arrange: "Share fulfilment update",
} as const;
export type OrderAction = keyof typeof orderActions;
export type MarketOrder = {
  id: string; requestId: string; buyer: boolean; version: number; state: keyof typeof orderStates;
  terms: Omit<CommercialTerms, "supplier">; quantity: number; reserved: number; expiresAt: string;
  createdAt: string; fulfilledAt: string | null;
  events: { action: OrderAction | "place"; side: "buyer" | "supplier"; at: string; note: string | null; version: number }[] | null;
};

export function availableOrderActions(order: Pick<MarketOrder, "buyer" | "state" | "terms">): OrderAction[] {
  const { buyer, state, terms } = order;
  if (buyer) {
    if (state === "dispatched" || state === "collected") return ["receive"];
    if (state === "delivered") return ["complete"];
    return ["pending", "confirmed", "preparing", "ready"].includes(state) ? ["cancel"] : [];
  }
  switch (state) {
    case "pending": return ["confirm", "reject"];
    case "confirmed": return ["prepare", "arrange", "cancel"];
    case "preparing": return [terms.fulfillment === "delivery" ? "dispatch" : "ready", "arrange", "cancel"];
    case "ready": return ["collect", "arrange", "cancel"];
    default: return [];
  }
}
