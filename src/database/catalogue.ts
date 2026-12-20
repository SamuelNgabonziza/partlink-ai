
import type { Catalogue, CompatibilityAssertion } from "../catalogue/types.ts";
import { validateCatalogue } from "../catalogue/validate.ts";

export type PublishedCatalogue = Catalogue & {
  readonly assertions: readonly (CompatibilityAssertion & { readonly decisionBasis: string })[];
};

export type CatalogueRead =
  | { readonly status: "ready"; readonly catalogue: PublishedCatalogue }
  | { readonly status: "empty" | "unavailable" | "invalid" | "aborted" };

export interface CatalogueRepository {
  getCurrent(signal?: AbortSignal): Promise<CatalogueRead>;
}

type JsonObject = Record<string, unknown>;

function object(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function hasStrings(row: JsonObject, keys: readonly string[]): boolean {
  return keys.every(key => text(row[key]));
}

function rows(value: unknown, check: (row: JsonObject) => boolean): boolean {
  return Array.isArray(value) && value.every(row => object(row) && check(row));
}

function isPublishedCatalogue(value: unknown): value is PublishedCatalogue {
  return object(value) && value.schemaVersion === 1 && text(value.revisionId) &&
    rows(value.revisions, row => hasStrings(row, ["id", "date", "summary"]) &&
      (row.previousId === undefined || text(row.previousId))) &&
    rows(value.manufacturers, row => hasStrings(row, ["id", "name"])) &&
    rows(value.families, row => hasStrings(row, ["id", "manufacturerId", "name"])) &&
    rows(value.models, row => hasStrings(row, ["id", "familyId", "name"]) &&
      Array.isArray(row.aliases) && row.aliases.every(text) &&
      rows(row.fields, field => hasStrings(field, ["id", "label"]) &&
        Array.isArray(field.values) && field.values.every(text))) &&
    rows(value.variants, row => hasStrings(row, ["id", "modelId", "name"]) &&
      rows(row.conditions, condition => hasStrings(condition, ["fieldId", "value"]))) &&
    rows(value.components, row => hasStrings(row, ["id", "name"]) &&
      (row.category === "keyboard" || row.category === "touchpad") &&
      (row.kind === "assembly" || row.kind === "standalone")) &&
    rows(value.parts, row => hasStrings(row, ["id", "manufacturerId", "componentId", "partNumber", "name"]) &&
      row.notes === undefined) &&
    rows(value.sources, row => hasStrings(row, ["id", "publisher", "title", "edition", "url"]) &&
      row.reuse === "public-approved") &&
    rows(value.assertions, row => hasStrings(row, ["id", "variantId", "partId", "decisionBasis"]) &&
      (row.effect === "compatible" || row.effect === "mismatch") &&
      (row.outsideScope === "unknown" || row.outsideScope === "mismatch") &&
      rows(row.citations, citation => hasStrings(citation, ["sourceId", "locator"])) &&
      object(row.verification) && row.verification.status === "verified" && text(row.verification.verifiedOn) &&
      (row.verification.reviewBy === undefined || text(row.verification.reviewBy)));
}

export function parsePublishedCatalogue(value: unknown): PublishedCatalogue {
  if (!isPublishedCatalogue(value)) throw new Error("Invalid published catalogue shape.");
  validateCatalogue(value);
  return value;
}

/** Reads the active public release. Draft and synthetic revisions are excluded by the release policy. */
export function createCatalogueRepository(projectUrl: string, publishableKey: string, request = fetch): CatalogueRepository {
  const origin = new URL(projectUrl);
  const loopback = origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  if ((!loopback && origin.protocol !== "https:") || origin.username || origin.password ||
      !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(publishableKey)) {
    throw new Error("A project origin and Supabase publishable key are required.");
  }

  const url = new URL("/rest/v1/catalogue_releases", origin);
  url.search = new URLSearchParams({ select: "revision_id,snapshot", retired_at: "is.null", limit: "2" }).toString();
  return {
    async getCurrent(signal) {
      const deadline = AbortSignal.timeout(5000);
      try {
        const response = await request(url, {
          headers: { apikey: publishableKey }, cache: "no-store", redirect: "error",
          signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        });
        if (!response.ok) return { status: "unavailable" };
        let result: unknown;
        try {
          result = await response.json();
        } catch {
          if (signal?.aborted) return { status: "aborted" };
          return { status: deadline.aborted ? "unavailable" : "invalid" };
        }
        if (!Array.isArray(result)) return { status: "invalid" };
        if (result.length === 0) return { status: "empty" };
        const release: unknown = result[0];
        if (result.length !== 1 || !object(release) || !text(release.revision_id)) return { status: "invalid" };

        try {
          const catalogue = parsePublishedCatalogue(release.snapshot);
          return catalogue.revisionId === release.revision_id ? { status: "ready", catalogue } : { status: "invalid" };
        } catch {
          return { status: "invalid" };
        }
      } catch {
        return { status: signal?.aborted ? "aborted" : "unavailable" };
      }
    },
  };
}
