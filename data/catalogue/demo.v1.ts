import type { Catalogue } from "../../src/catalogue/types.ts";

const modelId = "demo-arcfield-a14";
const sourceId = "synthetic-spec";
const verifiedOn = "2026-11-28";
const touchpadCondition = { fieldId: "connector", value: "wide" };
const multiAttributeModel = "demo-arcfield-x16";
const multiAttributeReview = "2026-12-05";
const keyboardConditions = [
  { fieldId: "connector", value: "32-pin" }, { fieldId: "width-mm", value: "280" },
  { fieldId: "layout", value: "us" }, { fieldId: "backlight", value: "present" },
  { fieldId: "voltage", value: "3.3 V" },
];

// Invented devices and parts for exercising the UI. No OEM claims.
export const demoCatalogue: Catalogue = {
  schemaVersion: 1,
  revisionId: "demo-1.1.0",
  revisions: [
    { id: "demo-1.0.0", date: verifiedOn, summary: "Synthetic workflow and verdict fixtures." },
    { id: "demo-1.1.0", previousId: "demo-1.0.0", date: multiAttributeReview, summary: "Synthetic multi-attribute keyboard evidence." },
  ],
  manufacturers: [
    { id: "demo-arcfield", name: "Arcfield" },
    { id: "demo-northwind", name: "Northwind" },
  ],
  families: [
    { id: "demo-arcbook", manufacturerId: "demo-arcfield", name: "Arcbook" },
    { id: "demo-northbook", manufacturerId: "demo-northwind", name: "Northbook" },
  ],
  models: [
    {
      id: modelId, familyId: "demo-arcbook", name: "Arcfield A14", aliases: ["A14-100", "Arcbook A14", "A14"],
      fields: [
        { id: "layout", label: "Keyboard layout", values: ["us", "uk"] },
        { id: "connector", label: "Touchpad connector", values: ["wide", "narrow"] },
      ],
    },
    { id: "demo-arcfield-a14s", familyId: "demo-arcbook", name: "Arcfield A14S", aliases: ["A14S-110", "A14S"], fields: [] },
    { id: "demo-northwind-n13", familyId: "demo-northbook", name: "Northwind N13", aliases: ["N13-200", "N13"], fields: [] },
    { id: multiAttributeModel, familyId: "demo-arcbook", name: "Arcfield X16", aliases: ["X16-530", "X16"], fields: [
      { id: "hardware-revision", label: "Hardware revision", values: ["A", "B"] },
      { id: "connector", label: "Keyboard connector", values: ["32-pin", "40-pin"] },
      { id: "width-mm", label: "Keyboard width (mm)", values: ["280", "290"] },
      { id: "layout", label: "Keyboard layout", values: ["us", "uk"] },
      { id: "backlight", label: "Backlight", values: ["present", "absent"] },
      { id: "voltage", label: "Keyboard supply voltage", values: ["3.3 V", "5 V"] },
    ] },
  ],
  variants: [
    { id: "demo-a14-us", modelId, name: "US layout", conditions: [{ fieldId: "layout", value: "us" }] },
    { id: "demo-a14-wide", modelId, name: "Wide connector", conditions: [touchpadCondition] },
    { id: "demo-a14-narrow", modelId, name: "Narrow connector", conditions: [{ fieldId: "connector", value: "narrow" }] },
    { id: "demo-n13-standard", modelId: "demo-northwind-n13", name: "Standard", conditions: [] },
    ...(["A", "B"] as const).map(revision => ({
      id: "demo-x16-" + revision, modelId: multiAttributeModel, name: "X16 revision " + revision,
      conditions: [{ fieldId: "hardware-revision", value: revision }, ...keyboardConditions],
    })),
  ],
  components: [
    { id: "keyboard-assembly", category: "keyboard", kind: "assembly", name: "Keyboard top-cover assembly" },
    { id: "keyboard-standalone", category: "keyboard", kind: "standalone", name: "Standalone keyboard" },
    { id: "touchpad-assembly", category: "touchpad", kind: "assembly", name: "Touchpad assembly" },
  ],
  parts: [
    { id: "demo-k101", manufacturerId: "demo-arcfield", componentId: "keyboard-assembly", partNumber: "AX-K14-101", name: "A14 US keyboard top cover" },
    { id: "demo-k102", manufacturerId: "demo-arcfield", componentId: "keyboard-standalone", partNumber: "AX-K14-102", name: "A14 bare keyboard candidate" },
    { id: "demo-t201", manufacturerId: "demo-arcfield", componentId: "touchpad-assembly", partNumber: "AX-T14-201", name: "A14 wide-connector touchpad" },
    { id: "demo-t202", manufacturerId: "demo-arcfield", componentId: "touchpad-assembly", partNumber: "AX-T14-202", name: "A14 narrow-connector touchpad" },
    { id: "demo-t299", manufacturerId: "demo-arcfield", componentId: "touchpad-assembly", partNumber: "AX-T14-299", name: "A14 touchpad with disputed evidence" },
    { id: "demo-n301", manufacturerId: "demo-northwind", componentId: "keyboard-assembly", partNumber: "NW-K13-301", name: "N13 keyboard top cover" },
    { id: "demo-x401", manufacturerId: "demo-arcfield", componentId: "keyboard-assembly", partNumber: "AX-K16-401", name: "X16 revision A keyboard" },
    { id: "demo-x402", manufacturerId: "demo-arcfield", componentId: "keyboard-assembly", partNumber: "AX-K16-402", name: "X16 revision B keyboard" },
  ],
  sources: [{
    id: sourceId, publisher: "PartLink synthetic fixtures", title: "Synthetic service records",
    edition: "Demo 1.1", url: "https://partlink.example/synthetic-service-records", reuse: "public-approved",
  }],
  assertions: [
    { id: "demo-assert-k101", variantId: "demo-a14-us", partId: "demo-k101", effect: "compatible", outsideScope: "mismatch", citations: [{ sourceId, locator: "Record S-01" }], verification: { status: "verified", verifiedOn } },
    { id: "demo-assert-t201", variantId: "demo-a14-wide", partId: "demo-t201", effect: "compatible", outsideScope: "mismatch", citations: [{ sourceId, locator: "Record S-02" }], verification: { status: "verified", verifiedOn } },
    { id: "demo-assert-t202", variantId: "demo-a14-narrow", partId: "demo-t202", effect: "compatible", outsideScope: "mismatch", citations: [{ sourceId, locator: "Record S-03" }], verification: { status: "verified", verifiedOn } },
    { id: "demo-assert-t299-a", variantId: "demo-a14-wide", partId: "demo-t299", effect: "compatible", outsideScope: "unknown", citations: [{ sourceId, locator: "Record S-04a" }], verification: { status: "verified", verifiedOn } },
    { id: "demo-assert-t299-b", variantId: "demo-a14-wide", partId: "demo-t299", effect: "mismatch", outsideScope: "unknown", citations: [{ sourceId, locator: "Record S-04b" }], verification: { status: "verified", verifiedOn } },
    { id: "demo-assert-n301", variantId: "demo-n13-standard", partId: "demo-n301", effect: "compatible", outsideScope: "unknown", citations: [{ sourceId, locator: "Record S-05" }], verification: { status: "verified", verifiedOn } },
    { id: "demo-assert-x401", variantId: "demo-x16-A", partId: "demo-x401", effect: "compatible", outsideScope: "mismatch", citations: [{ sourceId, locator: "Record S-06A" }], verification: { status: "verified", verifiedOn: multiAttributeReview } },
    { id: "demo-assert-x402", variantId: "demo-x16-B", partId: "demo-x402", effect: "compatible", outsideScope: "mismatch", citations: [{ sourceId, locator: "Record S-06B" }], verification: { status: "verified", verifiedOn: multiAttributeReview } },
  ],
};
