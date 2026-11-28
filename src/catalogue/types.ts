export interface Manufacturer {
  readonly id: string;
  readonly name: string;
}

export interface DeviceFamily {
  readonly id: string;
  readonly manufacturerId: string;
  readonly name: string;
}

export interface ConfigurationField {
  readonly id: string;
  readonly label: string;
  readonly values: readonly string[];
}

export interface DeviceModel {
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly fields: readonly ConfigurationField[];
}

export type Configuration = Readonly<Record<string, string | null>>;

export interface Condition {
  readonly fieldId: string;
  readonly value: string;
}

export interface ConfigurationVariant {
  readonly id: string;
  readonly modelId: string;
  readonly name: string;
  readonly conditions: readonly Condition[];
}

export interface Component {
  readonly id: string;
  readonly category: "keyboard" | "touchpad";
  readonly kind: "assembly" | "standalone";
  readonly name: string;
}

export interface ManufacturerPart {
  readonly id: string;
  readonly manufacturerId: string;
  readonly componentId: string;
  readonly partNumber: string;
  readonly name: string;
  readonly notes?: string;
}

export interface EvidenceSource {
  readonly id: string;
  readonly publisher: string;
  readonly title: string;
  readonly edition: string;
  readonly url: string;
  readonly reuse: "local-only" | "public-approved";
}

export interface Citation {
  readonly sourceId: string;
  readonly locator: string;
}

export type Verification =
  | { readonly status: "draft" | "withdrawn" }
  | { readonly status: "verified"; readonly verifiedOn: string; readonly reviewBy?: string };

export interface CompatibilityAssertion {
  readonly id: string;
  readonly variantId: string;
  readonly partId: string;
  readonly effect: "compatible" | "mismatch";
  // Use mismatch only when the source explicitly excludes configurations outside this scope.
  readonly outsideScope: "unknown" | "mismatch";
  readonly citations: readonly Citation[];
  readonly verification: Verification;
}

export interface CatalogueRevision {
  readonly id: string;
  readonly date: string;
  readonly previousId?: string;
  readonly summary: string;
}

export interface Catalogue {
  readonly schemaVersion: 1;
  readonly revisionId: string;
  readonly revisions: readonly CatalogueRevision[];
  readonly manufacturers: readonly Manufacturer[];
  readonly families: readonly DeviceFamily[];
  readonly models: readonly DeviceModel[];
  readonly variants: readonly ConfigurationVariant[];
  readonly components: readonly Component[];
  readonly parts: readonly ManufacturerPart[];
  readonly sources: readonly EvidenceSource[];
  readonly assertions: readonly CompatibilityAssertion[];
}
