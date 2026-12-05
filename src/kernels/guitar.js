/* Six-string guitar. */
(function (root, factory) {
  var def = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = def;
  } else {
    root.TabShop.registry.register(def);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function strings(labels, pitches) {
    return labels.map(function (label, i) { return { label: label, pitch: pitches[i] }; });
  }

  return {
    id: "guitar",
    name: "Guitar, six string",
    short: "Guitar",
    roles: { source: true, target: true },
    capo: { max: 12, label: "Capo" },
    frets: { max: 24, default: 19 },

    // Written high string first, the way guitar tab is laid out.
    tunings: [
      { id: "standard", name: "Standard, EADGBE", strings: strings(["e", "B", "G", "D", "A", "E"], [64, 59, 55, 50, 45, 40]) },
      { id: "dropd", name: "Drop D, DADGBE", strings: strings(["e", "B", "G", "D", "A", "D"], [64, 59, 55, 50, 45, 38]) },
      { id: "openg", name: "Open G, DGDGBD", strings: strings(["D", "B", "G", "D", "G", "D"], [62, 59, 55, 50, 43, 38]) },
      { id: "opend", name: "Open D, DADF#AD", strings: strings(["D", "A", "F#", "D", "A", "D"], [62, 57, 54, 50, 45, 38]) },
      { id: "dadgad", name: "DADGAD", strings: strings(["D", "A", "G", "D", "A", "D"], [62, 57, 55, 50, 45, 38]) }
    ],

    styles: [
      { id: "even", name: "Even, spread across the neck", penalties: [0, 0, 0.05, 0.1, 0.2, 0.3] },
      { id: "melody", name: "Melody high, bass low", penalties: [0, 0, 0.1, 0.5, 0.9, 1.2] }
    ],

    // A short original figure in standard tuning: open position, one chord,
    // one note down in the bass that will not fit a banjo neck.
    example: [
      "e|-------------------------------|",
      "B|-------3---3-------1---1-------|",
      "G|---0-------0---0-------0---0---|",
      "D|-2-----------------------------|",
      "A|-------------3-----------------|",
      "E|-3-----------------------------|"
    ]
  };
});
