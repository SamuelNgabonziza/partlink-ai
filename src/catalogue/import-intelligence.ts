import { identifierKey, importFields, maxImportRows, maxImportText } from "./import-contract.ts";
import type { DraftImport, ImportField, ImportValues, OriginalRow, PrivatePart } from "./import-contract.ts";

type Grid = { headings: string[]; rows: OriginalRow[] };
type Mapping = Partial<Record<ImportField, number>>;

function readSeparated(input: string, separator: string) {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let value = "";
  let state: "plain" | "quoted" | "closed" = "plain";
  let line = 1;
  let start = 1;
  const finishCell = () => {
    if (value.length > 640 || cells.length >= 24) throw new Error("Use at most 24 columns and 640 characters per cell.");
    cells.push(value);
    value = "";
    state = "plain";
  };
  const finishRow = () => {
    finishCell();
    if (cells.some(cell => cell.trim())) rows.push({ line: start, cells });
    if (rows.length > maxImportRows + 1) throw new Error("Use no more than 50 rows per import.");
    cells = [];
  };
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (state === "quoted") {
      if (char === '"' && input[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') state = "closed";
      else {
        if (char === "\n") line++;
        value += char;
      }
    } else if (char === separator) finishCell();
    else if (char === "\n") { finishRow(); start = ++line; }
    else if (state === "closed") {
      if (char !== " " && char !== "\t") throw new Error("Unexpected text after a quoted field on line " + line + ".");
    } else if (char === '"') {
      if (value) throw new Error("Unexpected quote on line " + line + ".");
      state = "quoted";
    } else value += char;
  }
  if (state === "quoted") throw new Error("An imported field has an unclosed quote.");
  if (value || cells.length || state === "closed") finishRow();
  return rows;
}

export function parseImport(input: string, headings: boolean, delimiter = "auto"): Grid {
  if (input.length > maxImportText || input.includes("\0")) throw new Error("Use a text import with up to 60,000 characters.");
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  // Dialect selection considers row consistency and width, including quoted separators.
  if (!["auto", ",", "\t", ";", "|"].includes(delimiter)) throw new Error("Unknown column separator.");
  const separators = delimiter === "auto" ? [",", "\t", ";", "|"] : [delimiter];
  const candidates = separators.flatMap(separator => {
    try {
      const rows = readSeparated(text, separator);
      const width = rows[0]?.cells.length ?? 0;
      return width > 1 ? [{ rows, width, consistent: rows.filter(row => row.cells.length === width).length }] : [];
    } catch (error) {
      if (delimiter !== "auto") throw error;
      return [];
    }
  }).sort((a, b) => b.consistent - a.consistent || b.width - a.width);
  const fit = candidates[0];
  if (!fit || fit.rows.length < (headings ? 2 : 1)) {
    throw new Error("No component rows could be read. Use CSV or separate pasted columns with tabs, semicolons or pipes. Check quotes and the row limit.");
  }
  const names = headings ? fit.rows[0]!.cells : Array.from({ length: fit.width }, (_, i) => "Column " + (i + 1));
  const data = headings ? fit.rows.slice(1) : fit.rows;
  if (data.length > maxImportRows) throw new Error("Use no more than 50 rows per import.");
  const irregular = data.find(row => row.cells.length !== names.length);
  if (irregular) throw new Error("Line " + irregular.line + " has a different number of columns. Quote values that contain your separator.");
  return { headings: names, rows: data.map(row => ({ ...row, headings: names })) };
}

const normalize = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const aliases: Record<ImportField, string[]> = {
  manufacturer: ["manufacturer", "brand", "device brand", "make", "oem", "fabricant"],
  model: ["model", "device", "device model", "laptop model", "model no", "hardware model", "modele"],
  partNumber: ["part number", "part no", "part id", "mpn", "pn", "p n", "sku", "item code", "component code"],
  category: ["category", "component", "component type", "part type", "type", "product group"],
  configuration: ["configuration", "attributes", "specifications", "specs", "variant"],
  connector: ["connector", "connector type", "interface"],
  layout: ["layout", "keyboard layout", "keymap"],
  price: ["price", "unit price", "cost", "unit cost", "amount"],
  currency: ["currency", "ccy", "currency code"],
  availability: ["availability", "stock", "stock status", "inventory", "in stock"],
  sourceReference: ["source reference", "source url", "reference", "source", "link", "url", "locator"],
};

function bigrams(text: string) {
  return new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2)));
}

function similarity(first: string, second: string) {
  if (first === second) return first ? 1 : 0;
  if (first.length < 3 || second.length < 3) return 0;
  const a = bigrams(first);
  const b = bigrams(second);
  return 2 * [...a].filter(piece => b.has(piece)).length / (a.size + b.size);
}

const valuePatterns: Partial<Record<ImportField, RegExp>> = {
  category: /\b(?:keyboard|trackpad|touchpad|touch pad|track pad|display|battery)\b/i,
  currency: /^(?:USD|UGX|EUR|GBP|KES|RWF|TZS|CAD|ZAR|NGN)$/i,
  availability: /^(?:available|unavailable|out of stock|in stock|backorder(?:ed)?|preorder)$/i,
  sourceReference: /^https?:\/\//i,
  configuration: /^\s*[a-z]+[\w -]*=/i,
};

function suggestMappings(grid: Grid) {
  const scores = importFields.flatMap(field => grid.headings.map((heading, column) => {
    const normalized = normalize(heading);
    const header = Math.max(...aliases[field].map(alias => similarity(normalized, alias)));
    const examples = grid.rows.slice(0, 12).map(row => row.cells[column]!.trim()).filter(Boolean);
    const pattern = valuePatterns[field];
    const semantic = pattern && examples.length && examples.every(value => pattern.test(value)) ? .8 : 0;
    return { field, column, score: Math.max(header, semantic) };
  })).filter(item => item.score >= .67).sort((a, b) => b.score - a.score);
  const mapping: Mapping = {};
  const used = new Set<number>();
  const uncertain: ImportField[] = [];
  for (const item of scores) {
    const { field, column, score } = item;
    if (used.has(column) || mapping[field] !== undefined) continue;
    const tied = scores.some(other => other !== item && (other.field === field || other.column === column) && other.score >= score - .06);
    if (tied) { if (!uncertain.includes(field)) uncertain.push(field); continue; }
    mapping[field] = column;
    if (score !== 1 && !uncertain.includes(field)) uncertain.push(field);
    used.add(column);
  }
  return { mapping, uncertain };
}

export function mappedRows(grid: Grid, mapping: Mapping): DraftImport[] {
  return grid.rows.map(original => {
    const values = Object.fromEntries(importFields.map(field => [field, original.cells[mapping[field] ?? -1] ?? ""])) as ImportValues;
    const priceWithCode = values.price.trim().match(/^([A-Za-z]{3})\s+(\d+(?:\.\d+)?)$/);
    if (!values.currency && priceWithCode) {
      values.currency = priceWithCode[1]!.toUpperCase();
      values.price = priceWithCode[2]!;
    }
    return { values, original };
  });
}

function matchParts<T extends PrivatePart>(parts: readonly T[], raw: string, source: "typed" | "ocr" = "typed") {
  const excerpt = raw.slice(0, 4000);
  const query = normalize(source === "ocr"
    ? excerpt.replace(/^[ \t]*(?:S[ \t]*\/[ \t]*N|SERIAL(?:[ \t]+(?:NUMBER|NO\.?))?)[ \t:#].*$/gim, "") : excerpt);
  const key = identifierKey(query);
  if (key.length < 2) return [];
  const words = new Set(query.split(" "));
  return parts.flatMap((part, index) => {
    const id = identifierKey(part.partNumber);
    const model = normalize(part.model);
    const detail = [model, normalize(part.manufacturer), normalize(part.category)].join(" ");
    const tokens = new Set(detail.split(" "));
    const count = [...words].filter(word => tokens.has(word)).length;
    const identifier = query.includes(normalize(part.partNumber)) &&
      (" " + query + " ").includes(" " + normalize(part.partNumber) + " ");
    const exact = id === key || identifier;
    const modelMatch = (" " + query + " ").includes(" " + model + " ");
    const distance = Math.max(similarity(id, key), similarity(identifierKey(model), key));
    const score = exact ? 3 : modelMatch ? 2 + count / 100 : count && count === words.size ? 1.5 :
      words.size <= 3 && key.length >= 5 && distance >= .8 ? distance : 0;
    return score ? [{ part, score, index, reason: exact ? "Identifier match" : modelMatch ? "Model match" :
      score === 1.5 ? "Matching catalogue terms" : "Similar text · verify the identifier" }] : [];
  }).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 20);
}

export interface ImportIntelligence {
  propose(grid: Grid): ReturnType<typeof suggestMappings>;
  search<T extends PrivatePart>(parts: readonly T[], text: string, source?: "typed" | "ocr"): ReturnType<typeof matchParts<T>>;
}

export const localImportIntelligence: ImportIntelligence = { propose: suggestMappings, search: matchParts };
