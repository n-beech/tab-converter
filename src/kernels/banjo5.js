/*
 * Five-string banjo.
 *
 * The fifth string is the interesting part: it starts at the fifth fret, so a
 * capo on the neck does not cross it, and it is a drone rather than a melody
 * string. It gets capoed:false, a two-fret ceiling, its own cost, and a list
 * of spike positions the player can choose from.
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

  var NOTE_NAMES = ["C", "C sharp", "D", "E flat", "E", "F", "F sharp", "G", "G sharp", "A", "B flat", "B"];

  function noteName(pitch) {
    return NOTE_NAMES[((pitch % 12) + 12) % 12];
  }

  // The open pitch, then the spike positions above it. A spike at fret n
  // raises the fifth string by n minus 5 semitones.
  function spikes(open) {
    var out = [{ pitch: open, name: noteName(open) + ", open" }];
    for (var i = 1; i <= 5; i++) {
      out.push({ pitch: open + i, name: noteName(open + i) + ", spike " + (5 + i) });
    }
    return out;
  }

  function fifth(pitch, label) {
    return {
      label: label,
      pitch: pitch,
      capoed: false,
      maxFret: 2,
      penalty: { open: 0.25, fretted: 2.2 },
      options: spikes(pitch),
      optionLabel: "Fifth string sounds"
    };
  }

  function longStrings(labels, pitches) {
    return labels.map(function (label, i) { return { label: label, pitch: pitches[i] }; });
  }

  // Written first string first, fifth string last, the way banjo tab is laid out.
  function tuning(id, name, labels, pitches, fifthPitch, fifthLabel) {
    return {
      id: id,
      name: name,
      strings: longStrings(labels, pitches).concat([fifth(fifthPitch, fifthLabel)])
    };
  }

  return {
    id: "banjo5",
    name: "Banjo, five string",
    short: "Banjo",
    roles: { source: true, target: true },
    capo: { max: 7, label: "Capo" },
    frets: { max: 22, default: 17 },

    tunings: [
      tuning("openg", "Open G, gDGBD", ["D", "B", "G", "D"], [62, 59, 55, 50], 67, "g"),
      tuning("doublec", "Double C, gCGCD", ["D", "C", "G", "C"], [62, 60, 55, 48], 67, "g"),
      tuning("sawmill", "Sawmill, gDGCD", ["D", "C", "G", "D"], [62, 60, 55, 50], 67, "g"),
      tuning("opend", "Open D, f#DF#AD", ["D", "A", "F#", "D"], [62, 57, 54, 50], 66, "f#")
    ],

    styles: [
      { id: "claw", name: "Clawhammer, favour strings 1 to 3", penalties: [0, 0, 0.15, 0.75] },
      { id: "even", name: "Even, use all four long strings", penalties: [0, 0, 0.05, 0.15] }
    ],

    // A short original figure in open G: drop-thumb drone, one hammer-on.
    example: [
      "D|-----0-------0-----------------|",
      "B|---------1-------1-------------|",
      "G|-0h2-----------------0h2-------|",
      "D|-------------------------------|",
      "g|-------0-------0-------0-------|"
    ]
  };
});
