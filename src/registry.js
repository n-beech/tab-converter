/*
 * Kernel registry.
 *
 * A kernel describes one fretted instrument: its tunings, how far a capo
 * reaches, how expensive each string is to reach for, and whether it can act
 * as a source of tab, a target, or both. The engine knows nothing about any
 * particular instrument; it only knows this shape.
 *
 * Kernel:
 *   id        unique slug
 *   name      full name for menus
 *   short     name used inline in headings
 *   roles     { source: bool, target: bool }
 *   tunings   [ Tuning ], first is the default
 *   capo      { max, label } or null when the instrument takes no capo
 *   frets     { max, default }
 *   styles    [ Style ], first is the default; only used when a target
 *
 * Tuning:
 *   id, name
 *   strings   [ String ], in the order the tab lines are written,
 *             top line first
 *
 * String:
 *   label     character used at the head of the tab line
 *   pitch     MIDI pitch of the open string
 *   capoed    false for a string a capo does not cross, such as a banjo
 *             fifth; defaults to true
 *   maxFret   per-string limit, for short strings; defaults to the kernel's
 *   penalty   { open, fretted } to override the style's cost for this string
 *   options   [ { pitch, name } ] when the player can retune this one string
 *             on its own, such as with a fifth-string spike
 *   optionLabel  menu label for those options
 *
 * Style:
 *   id, name
 *   penalties [ number ] per string, added to the cost of choosing it
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.TabShop = root.TabShop || {};
    root.TabShop.registry = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var kernels = {};
  var order = [];

  function fail(msg) { throw new Error("kernel: " + msg); }

  function validate(def) {
    if (!def || typeof def !== "object") fail("definition must be an object");
    if (!def.id) fail("needs an id");
    if (!def.name) fail("'" + def.id + "' needs a name");
    if (!def.roles || (!def.roles.source && !def.roles.target)) {
      fail("'" + def.id + "' must be usable as a source, a target, or both");
    }
    if (!Array.isArray(def.tunings) || !def.tunings.length) fail("'" + def.id + "' needs at least one tuning");
    def.tunings.forEach(function (t, i) {
      if (!t.id || !t.name) fail("'" + def.id + "' tuning " + i + " needs an id and a name");
      if (!Array.isArray(t.strings) || t.strings.length < 2) fail("'" + def.id + "/" + t.id + "' needs strings");
      t.strings.forEach(function (s, j) {
        if (typeof s.pitch !== "number") fail("'" + def.id + "/" + t.id + "' string " + j + " needs a pitch");
        if (!s.label) fail("'" + def.id + "/" + t.id + "' string " + j + " needs a label");
      });
    });
    if (def.roles.target && (!Array.isArray(def.styles) || !def.styles.length)) {
      fail("'" + def.id + "' is a target, so it needs at least one style");
    }
  }

  function register(def) {
    validate(def);
    if (!kernels[def.id]) order.push(def.id);
    kernels[def.id] = def;
    return def;
  }

  function get(id) {
    return Object.prototype.hasOwnProperty.call(kernels, id) ? kernels[id] : null;
  }

  function require_(id, role) {
    var k = get(id);
    if (!k) throw new Error("no kernel registered as '" + id + "'");
    if (role && !k.roles[role]) throw new Error("'" + id + "' cannot be used as a " + role);
    return k;
  }

  function all() {
    return order.map(function (id) { return kernels[id]; });
  }

  function sources() { return all().filter(function (k) { return k.roles.source; }); }
  function targets() { return all().filter(function (k) { return k.roles.target; }); }

  function tuningOf(kernel, id) {
    var list = kernel.tunings;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }

  function styleOf(kernel, id) {
    var list = kernel.styles || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0] || { id: "even", name: "Even", penalties: [] };
  }

  function clear() { kernels = {}; order = []; }

  return {
    register: register,
    get: get,
    need: require_,
    all: all,
    sources: sources,
    targets: targets,
    tuningOf: tuningOf,
    styleOf: styleOf,
    clear: clear
  };
});
