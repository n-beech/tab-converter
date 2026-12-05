/*
 * Irish tenor banjo. Four strings, no drone, short neck. Tuned GDAE like a
 * mandolin but an octave down, which is why so much fiddle and mandolin
 * material transfers to it directly.
 *
 * Seventeen frets is the usual Irish neck; nineteen-fret necks exist, so the
 * ceiling allows for one and the default stays where most players live.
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
    id: "tenorbanjo",
    name: "Banjo, Irish tenor",
    short: "Tenor banjo",
    roles: { source: true, target: true },
    capo: { max: 7, label: "Capo" },
    frets: { max: 19, default: 14 },

    tunings: [
      tuning("gdae", "Irish, GDAE", ["E", "A", "D", "G"], [64, 57, 50, 43]),
      tuning("cgda", "Standard tenor, CGDA", ["A", "D", "G", "C"], [69, 62, 55, 48]),
      tuning("gdad", "GDAD", ["D", "A", "D", "G"], [62, 57, 50, 43])
    ],

    styles: [
      { id: "even", name: "Even, single line across the neck", penalties: [0, 0, 0.05, 0.1] },
      { id: "open", name: "Low position, favour open strings", penalties: [0, 0.05, 0.1, 0.15] }
    ],

    // A short original figure in GDAE, the shape of a reel's opening bar.
    example: [
      "E|-----------------0---2---0---|",
      "A|-0---2---4---2---------------|",
      "D|-----------------------------|",
      "G|-----------------------------|"
    ]
  };
});
