/*
 * Mandolin. Four courses of paired strings, written as four tab lines, since
 * the pair is fretted as one. Tuned in fifths, an octave above the Irish
 * tenor banjo.
 */
(function (root, factory) {
  var def = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = def;
  } else {
    root.TabShop.registry.register(def);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function tuning(id, name, labels, pitches) {
    return {
      id: id,
      name: name,
      strings: labels.map(function (label, i) { return { label: label, pitch: pitches[i] }; })
    };
  }

  return {
    id: "mandolin",
    name: "Mandolin",
    short: "Mandolin",
    roles: { source: true, target: true },
    capo: { max: 7, label: "Capo" },
    frets: { max: 24, default: 15 },

    // Written first course first.
    tunings: [
      tuning("gdae", "Standard, GDAE", ["E", "A", "D", "G"], [76, 69, 62, 55]),
      tuning("crossg", "Cross G, GDGD", ["D", "G", "D", "G"], [74, 67, 62, 55]),
      tuning("crossa", "Cross A, AEAE", ["E", "A", "E", "A"], [76, 69, 64, 57]),
      tuning("openg", "Open G, GDGB", ["B", "G", "D", "G"], [71, 67, 62, 55])
    ],

    styles: [
      { id: "melody", name: "Melody on the top courses", penalties: [0, 0, 0.4, 0.9] },
      { id: "even", name: "Even, spread across the courses", penalties: [0, 0, 0.1, 0.2] }
    ],

    // A short original figure in GDAE.
    example: [
      "E|-------------------0---2---|",
      "A|-----0---2---0-------------|",
      "D|-0-------------------------|",
      "G|---------------------------|"
    ]
  };
});
