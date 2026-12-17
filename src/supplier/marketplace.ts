import { uuid } from "../sync/contracts.ts";
import { isCurrency, parseMoney } from "../workflow/quotation.ts";
import { availabilityLabels, conditions } from "./inventory.ts";

export const marketplacePath = "/supplier-offers";
export const marketplaceSort = { relevant: "Most relevant", recent: "Recently updated", "price-asc": "Lowest price", "price-desc": "Highest price" } as const;
export const marketplaceText = { q: "Search parts", manufacturer: "Manufacturer", model: "Device model", component: "Component name",
  part: "Part number", category: "Category", location: "Supplier town or country code" } as const;
export const marketplaceSpecLabels = { connector: "Connector", layout: "Layout", voltage: "Voltage", dimensions: "Dimensions",
  backlight: "Backlight", nfc: "NFC", resolution: "Resolution", capacity: "Capacity", interface: "Interface", revision: "Revision" } as const;

export type SearchParams = Record<string, string | string[] | undefined>;

export function marketplaceSearch(input: SearchParams) {
  function field(key: string, max = 120) {
    const raw = input[key];
    return typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "";
  }
  const values = Object.fromEntries(Object.keys(marketplaceText).map(key => [key, field(key, key === "part" ? 160 : 120)])) as
    Record<keyof typeof marketplaceText, string>;
  const currency = field("currency");
  const condition = field("condition");
  const availability = field("availability");
  const sort = field("sort");
  const min = field("min", 19);
  const max = field("max", 19);
  function parsePrice(value: string) {
    if (!isCurrency(currency)) return null;
    try { return parseMoney(value, currency); } catch { return null; }
  }
  const minimum = min ? parsePrice(min) : null;
  const maximum = max ? parsePrice(max) : null;
  const priceSorting = sort === "price-asc" || sort === "price-desc";
  const issue = (min || max || priceSorting) && !isCurrency(currency) ? "Choose a currency before filtering or sorting by price."
    : (min && (minimum === null || minimum > 900000000000)) || (max && (maximum === null || maximum > 900000000000))
      ? "Enter a valid price range for the selected currency."
      : minimum !== null && maximum !== null && minimum > maximum ? "Minimum price must be no higher than maximum price."
        : values.part && !/[a-z0-9]/i.test(values.part) ? "Enter a part number containing letters or digits." : "";
  const pageInput = field("page");
  const page = /^\d{1,3}$/.test(pageInput) ? Math.max(1, Math.min(200, Number(pageInput))) : 1;
  const alternatives = field("alternatives") === "1" && Boolean(values.manufacturer && values.model && values.category && values.part);
  const supplier = field("supplier");
  const form = { ...values, currency: isCurrency(currency) ? currency : "", condition: Object.hasOwn(conditions, condition) ? condition : "",
    availability: Object.hasOwn(availabilityLabels, availability) ? availability : "",
    sort: Object.hasOwn(marketplaceSort, sort) ? sort : "relevant", min, max, alternatives: alternatives ? "1" : "" };
  const query = Object.fromEntries(Object.entries({ ...form, min: minimum, max: maximum, supplier: uuid(supplier) ? supplier : "", page })
    .filter(([, value]) => value !== "" && value !== null));
  function url(path: string, target: number) {
    const params = new URLSearchParams(Object.entries(form).filter(([, value]) => value));
    if (target > 1) params.set("page", String(target));
    return path + (params.size ? "?" + params : "");
  }
  return { issue, form, page, query, url };
}

export function marketplacePartLink(part: { manufacturer: string; model?: string; part?: string; category?: string }) {
  const params = new URLSearchParams(Object.entries(part).filter((pair): pair is [string, string] => Boolean(pair[1])));
  if (part.model && part.part && part.category) params.set("alternatives", "1");
  return marketplacePath + "?" + params;
}
