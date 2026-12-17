import { formText } from "../auth/input.ts";
import { uuid } from "../sync/contracts.ts";
import { isCurrency, parseMoney, type Currency } from "./quotation.ts";

export const quotationPath = "/account/quotations";
export const commercialStates = { draft: "Private draft", requested: "Requested", "under-review": "Under review", quoted: "Quoted",
  "revision-requested": "Revision requested", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn", expired: "Expired" } as const;
export const quoteActivity = { draft: "Draft created", send: "Request sent", review: "Review started", quote: "Quotation submitted",
  counter: "Revision requested", accept: "Terms accepted", decline: "Request declined", withdraw: "Request withdrawn",
  "withdraw-quote": "Quotation withdrawn" } as const;

type State = keyof typeof commercialStates;
export type QuoteAction = keyof typeof quoteActivity;
export type Fulfillment = "delivery" | "collection";
export type CommercialTerms = {
  quoteVersion: number; manufacturer: string; model: string; partNumber: string; category: string; condition: string;
  supplierName: string; supplier: string; requestedQuantity: number; offeredQuantity: number; currency: Currency;
  unitMinor: number; deliveryMinor: number; totalMinor: number; validUntil: string; fulfillment: Fulfillment;
  deliveryTerms: string; reportedAvailability: string;
};
type Proposal = { currency: Currency; unitMinor?: number; deliveryMinor?: number; fulfillment?: Fulfillment };
export type QuoteEvent = { version: number; side: "buyer" | "supplier"; action: QuoteAction; at: string; note: string | null;
  terms: CommercialTerms | null; proposal: Proposal | null };
export type CommercialRequest = {
  id: string; buyer: boolean; listing: string; version: number; manufacturer: string; model: string; partNumber: string;
  supplierName: string; category: string; condition: string; requirements: string | null; quantity: number; currency: Currency;
  fulfillment: Fulfillment; requiredBy: string | null; deadline: string; activityAt: string; activity: QuoteAction;
  side: "buyer" | "supplier"; state: State; events: QuoteEvent[] | null;
  comparison?: Pick<CommercialTerms, "offeredQuantity" | "currency" | "unitMinor" | "deliveryMinor" | "totalMinor" | "validUntil"> | null;
};

function textField(form: FormData, key: string, limit: number) {
  const value = formText(form, key).trim().replace(/\r?\n/g, " ");
  if (value.length > limit || /[\u0000-\u001f\u007f]/.test(value) || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(value)) {
    throw new Error("Use concise quotation details without contact information.");
  }
  return value;
}

export function readCommercialCommand(form: FormData, currency?: Currency) {
  const action = formText(form, "action") as QuoteAction;
  const requestId = formText(form, "requestId");
  const operationId = formText(form, "operationId");
  const version = formText(form, "version");
  if (!Object.hasOwn(quoteActivity, action) || !uuid(requestId) || !uuid(operationId) ||
    !/^(0|[1-9]\d{0,2})$/.test(version) || Number(version) > 250 || form.get("confirmed") !== "yes") {
    throw new Error("Reopen the quotation and confirm this action.");
  }
  const command = { action, requestId, operationId, version: Number(version), confirmed: true };
  const note = textField(form, "note", 600);
  const quantity = () => {
    const count = formText(form, "quantity");
    if (!/^[1-9]\d{0,2}$/.test(count)) throw new Error("Enter a quantity between 1 and 999.");
    return Number(count);
  };
  const fulfillment = formText(form, "fulfillment");
  if (fulfillment && fulfillment !== "delivery" && fulfillment !== "collection") throw new Error("Choose delivery or collection.");
  if (action === "draft") {
    const listingId = formText(form, "listingId");
    const requiredBy = formText(form, "requiredBy");
    if (!uuid(listingId) || !fulfillment || (requiredBy && !/^\d{4}-\d{2}-\d{2}$/.test(requiredBy))) {
      throw new Error("Choose a live listing, fulfillment method and valid date.");
    }
    return { ...command, listingId, quantity: quantity(), fulfillment, requiredBy: requiredBy || null,
      requirements: textField(form, "requirements", 1200) };
  }
  if (action === "quote" || action === "counter") {
    if (!isCurrency(currency)) throw new Error("The request currency could not be loaded.");
    const price = formText(form, "unitPrice");
    const charge = formText(form, "deliveryCost");
    const unitMinor = price ? parseMoney(price, currency) : null;
    const deliveryMinor = charge ? parseMoney(charge, currency) : action === "quote" ? 0 : null;
    if ((unitMinor !== null && (unitMinor < 1 || unitMinor > 900000000000)) ||
      (deliveryMinor !== null && deliveryMinor > 900000000000) ||
      (fulfillment === "collection" && deliveryMinor)) throw new Error("Review the price and delivery cost for this currency.");
    if (action === "counter") {
      if (!note && unitMinor === null && deliveryMinor === null && !fulfillment) throw new Error("Enter at least one change to propose.");
      return { ...command, currency, unitMinor, deliveryMinor, fulfillment: fulfillment || null, note };
    }
    const valid = formText(form, "validDays");
    const availability = formText(form, "availability");
    if (!unitMinor || !note || !fulfillment || !/^([1-9]|[12]\d|30)$/.test(valid) ||
      !["in-stock", "backorder", "out-of-stock", "unknown"].includes(availability)) {
      throw new Error("Review the price, delivery terms, availability and validity.");
    }
    return { ...command, currency, unitMinor, deliveryMinor, fulfillment, quantity: quantity(), validDays: Number(valid), availability, note };
  }
  if (action === "decline" && !note) throw new Error("Enter a short reason for declining.");
  return { ...command, ...(note ? { note } : {}) };
}

export function currentQuote(request: CommercialRequest) {
  if (request.state === "accepted") return request.events?.find(event => event.action === "accept")?.terms;
  return request.events?.find(event => event.action === "quote")?.terms;
}

export function canAcceptCommercialQuote(request: CommercialRequest, terms: CommercialTerms) {
  return request.buyer && request.state === "quoted" && terms.quoteVersion === request.version &&
    terms.offeredQuantity === request.quantity && ["in-stock", "backorder"].includes(terms.reportedAvailability);
}
