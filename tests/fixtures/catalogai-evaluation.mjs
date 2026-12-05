// Original synthetic supplier examples. The testing portion uses identities, column orders
// and dialects absent from the built-in UI sample. It is a small regression set.
export const extraction = [
  {
    dialect: "csv sample",
    input: 'Brand,Device,MPN,Component Type,Connector,Price,Currency,Stock,Reference\nArcfield,Arcfield A14,AX-T14-201,Trackpad,wide,85000,UGX,Available,Demo row 1',
    expected: { manufacturer: "Arcfield", model: "Arcfield A14", partNumber: "AX-T14-201", category: "touchpad",
      attributes: { connector: "wide" }, price: "85000", currency: "UGX", availability: "in stock", sourceReference: "Demo row 1" },
  },
  {
    dialect: "unseen semicolon export and reordered fields",
    input: 'MPN;Stock status;Fabricant;Modèle;Category;Specifications;Unit cost;Currency code;Locator\nSL-KB-981;Unavailable;Sunrise Labs;Sundial 18;Keyboard assembly;"layout=uk;backlight=yes";"1,200.50";USD;"Page 3; line 4"',
    expected: { manufacturer: "Sunrise Labs", model: "Sundial 18", partNumber: "SL-KB-981", category: "keyboard assembly",
      attributes: { backlight: "yes", layout: "uk" }, price: "1200.50", currency: "USD", availability: "out of stock", sourceReference: "Page 3; line 4" },
  },
  {
    dialect: "unseen pasted TSV with inline price code",
    input: "OEM\tHardware model\tItem code\tProduct group\tUnit price\tStock\tConnector type\nNimbus Works\tMistbook 23\tNW-PAD-230\tTouch Pad\tEUR 49.95\tBackordered\tSlim",
    expected: { manufacturer: "Nimbus Works", model: "Mistbook 23", partNumber: "NW-PAD-230", category: "touchpad",
      attributes: { connector: "slim" }, price: "49.95", currency: "EUR", availability: "backorder", sourceReference: null },
  },
  {
    dialect: "unseen pipe-separated clipboard",
    input: "Make|Laptop model|SKU|Component|Keyboard layout|Source reference\nQuill Systems|Atlas 4|QS-K04-9|Key Board|US|Binder A, entry 3",
    expected: { manufacturer: "Quill Systems", model: "Atlas 4", partNumber: "QS-K04-9", category: "keyboard",
      attributes: { layout: "us" }, price: null, currency: null, availability: null, sourceReference: "Binder A, entry 3" },
  },
];

export const retrieval = [
  ["SL-KB-981", "SL-KB-981"],
  ["slkb981", "SL-KB-981"],
  ["Sundial 18 keyboard", "SL-KB-981"],
  ["Mistbook", "NW-PAD-230"],
  ["QS K04 9", "QS-K04-9"],
  ["AX T14 201", "AX-T14-201"],
  ["Sundial 81", "SL-KB-981"],
  ["Unknown maker ZZ", null],
];
