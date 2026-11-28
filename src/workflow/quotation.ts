export const currencies = { UGX: 0, KES: 2, USD: 2 } as const;
export type Currency = keyof typeof currencies;

export function isCurrency(input: unknown): input is Currency {
  return typeof input === "string" && Object.hasOwn(currencies, input);
}

export function parseMoney(input: string, currency: Currency): number {
  const value = input.trim();
  const places = currencies[currency];
  if (value.length > 18 || !/^\d+(?:\.\d+)?$/.test(value)) throw new Error("Use a non-negative amount without separators.");
  const [whole = "", fraction = ""] = value.split(".");
  if (fraction.length > places) throw new Error(currency + " accepts " + places + " decimal places.");
  const minor = Number(whole + fraction.padEnd(places, "0"));
  if (!Number.isSafeInteger(minor)) throw new Error("The amount is too large.");
  return minor;
}

export interface QuoteInput {
  unitCost: string;
  transport: string;
  additional: string;
  labourCost: string;
  labourCharge: string;
  partsCharge: string;
}

export interface Offer {
  id: string;
  supplier: string;
  unitCost: string;
  transport: string;
  note: string;
  simulated: boolean;
  currency: Currency;
}

export function parseQuantity(input: string): number {
  if (!/^[1-9]\d{0,2}$/.test(input.trim())) throw new Error("Enter a quantity from 1 to 999.");
  return Number(input);
}

export function landedCost(unitCost: string, transport: string, quantity: number, currency: Currency): number {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) throw new Error("Enter a quantity from 1 to 999.");
  const total = parseMoney(unitCost, currency) * quantity + parseMoney(transport, currency);
  if (!Number.isSafeInteger(total)) throw new Error("The sourcing total is too large.");
  return total;
}

export function calculateQuote(input: QuoteInput, quantity: number, currency: Currency) {
  const sourcing = landedCost(input.unitCost, input.transport, quantity, currency);
  const cost = sourcing + parseMoney(input.additional, currency) + parseMoney(input.labourCost, currency);
  const revenue = parseMoney(input.partsCharge, currency) + parseMoney(input.labourCharge, currency);
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(revenue)) throw new Error("The quotation total is too large.");
  const profit = revenue - cost;
  return { sourcing, cost, revenue, profit, margin: revenue === 0 ? null : 100 * (profit / revenue) };
}

export function formatMoney(amount: number, currency: Currency): string {
  const places = currencies[currency];
  const formatter = moneyFormats[currency] ??= new Intl.NumberFormat("en-UG", {
    style: "currency", currency, currencyDisplay: "code", minimumFractionDigits: places, maximumFractionDigits: places,
  });
  return formatter.format(amount / 10 ** places);
}

const moneyFormats: Partial<Record<Currency, Intl.NumberFormat>> = {};
