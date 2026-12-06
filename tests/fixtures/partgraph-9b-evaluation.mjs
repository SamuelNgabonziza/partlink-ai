// Original held-out combinations against the synthetic service records.
export const observed = { "hardware-revision": "B", connector: "32-pin", "width-mm": "280",
  layout: "us", backlight: "present", voltage: "3.3 V" };

export const heldOut = [
  { partId: "demo-x402", configuration: observed, expected: "documented-compatible" },
  { partId: "demo-x401", configuration: observed, expected: "documented-mismatch", alternative: "demo-x402" },
  { partId: "demo-x402", configuration: { ...observed, "width-mm": "290" }, expected: "documented-mismatch" },
  { partId: "demo-x402", configuration: { ...observed, voltage: "5 V", backlight: "absent" }, expected: "documented-mismatch" },
  { partId: "demo-x402", configuration: { ...observed, voltage: null, layout: null }, expected: "conditional-compatibility" },
  { partId: "demo-x402", configuration: { ...observed, connector: "wrong value" }, expected: "insufficient-information" },
  { partId: "not-reviewed", configuration: {}, expected: "insufficient-information" },
  { modelId: "unknown", partId: "demo-x402", configuration: {}, expected: "unsupported-device" },
  { modelId: "demo-arcfield-a14", component: "touchpad-assembly", partId: "demo-t299",
    configuration: { connector: "wide" }, expected: "conflicting-evidence", alternative: "demo-t201" },
  { partId: "demo-x402", configuration: { ...observed, "hardware-revision": null }, expected: "conditional-compatibility" },
  { partId: "demo-x402", configuration: { ...observed, "hardware-revision": "B or A" }, expected: "insufficient-information" },
  { modelId: "demo-arcfield-a14", component: "touchpad-assembly", partId: "demo-t201",
    configuration: { connector: "narrow" }, expected: "documented-mismatch", alternative: "demo-t202" },
];
