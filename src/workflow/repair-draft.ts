import type { Configuration } from "../catalogue/types.ts";
import type { Currency, Offer, QuoteInput } from "./quotation.ts";

export interface RepairDraft {
  modelId: string;
  componentId: string;
  partId: string;
  configuration: Configuration;
  quantity: string;
  location: string;
  requirements: string;
  enquiry: string;
  offers: Offer[];
  selectedOfferId: string;
  currency: Currency;
  quote: QuoteInput;
}

export function newRepair(currency: Currency = "UGX", category: "keyboard" | "touchpad" = "keyboard"): RepairDraft {
  return {
    modelId: "", componentId: category === "keyboard" ? "keyboard-assembly" : "touchpad-assembly",
    partId: "", configuration: {}, quantity: "1", location: "", requirements: "", enquiry: "", offers: [],
    selectedOfferId: "", currency,
    quote: { unitCost: "", transport: "0", additional: "0", labourCost: "0", partsCharge: "", labourCharge: "0" },
  };
}
