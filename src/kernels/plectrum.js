/*
 * Plectrum banjo. A five-string banjo neck with the fifth string left off:
 * four strings, twenty-two frets, no drone. Tuned CGBD, a whole tone below
 * the five-string's long strings, which is why five-string chord shapes
 * transfer to it with the shape intact and the name moved.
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
    id: "plectrum",
    name: "Banjo, plectrum",
    short: "Plectrum banjo",
    roles: { source: true, target: true },
    capo: { max: 7, label: "Capo" },
    frets: { max: 22, default: 17 },

    tunings: [
      tuning("cgbd", "Standard, CGBD", ["D", "B", "G", "C"], [62, 59, 55, 48]),
      tuning("chicago", "Chicago, DGBE", ["E", "B", "G", "D"], [64, 59, 55, 50]),
      tuning("dgbd", "Open D, DGBD", ["D", "B", "G", "D"], [62, 59, 55, 50])
    ],

    styles: [
      { id: "chord", name: "Chord melody, favour the top strings", penalties: [0, 0.05, 0.3, 0.7] },
      { id: "even", name: "Even, spread across the neck", penalties: [0, 0, 0.05, 0.15] }
    ],

    // A short original figure in CGBD: a chord, then a walking bass answer.
    example: [
      "D|-2-------2-----------------|",
      "B|-0-------0-----------------|",
      "G|-0-------0-----------------|",
      "C|-----2-------4---5---4-----|"
    ]
  };
});
