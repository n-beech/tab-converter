/*
 * DOM layer. Every control here is built from the registry, so adding a kernel
 * adds menu entries without touching this file or the markup.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./registry.js"), require("./engine.js"));
  } else {
    root.TabShop = root.TabShop || {};
    root.TabShop.ui = factory(root.TabShop.registry, root.TabShop.engine);
    if (root.document) {
      if (root.document.readyState === "loading") {
        root.document.addEventListener("DOMContentLoaded", root.TabShop.ui.init);
      } else {
        root.TabShop.ui.init();
      }
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (registry, engine) {
  "use strict";

  function el(tag, attrs, kids) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") node.textContent = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (kid) { node.appendChild(kid); });
    return node;
  }

  function field(id, label, control) {
    control.id = id;
    return el("div", { "class": "field" }, [el("label", { "for": id, text: label }), control]);
  }

  function select(options, value) {
    var s = el("select");
    options.forEach(function (o) {
      var opt = el("option", { value: String(o.value), text: o.label });
      if (String(o.value) === String(value)) opt.selected = true;
      s.appendChild(opt);
    });
    return s;
  }

  function number(value, min, max) {
    var i = el("input", { type: "number", inputmode: "numeric", min: String(min), max: String(max) });
    i.value = String(value);
    return i;
  }

  function init() {
    var $ = function (id) { return document.getElementById(id); };
    var out = $("output");
    if (!out) return;

    var state = {
      source: { kernel: null, tuning: null, capo: 0 },
      target: { kernel: null, tuning: null, capo: 0, style: null, maxFret: null, stringPitches: {} },
      transpose: 0,
      lyrics: true,
      wrap: 58,
      wrapTouched: false
    };

    var sources = registry.sources();
    var targets = registry.targets();
    state.source.kernel = (sources[0] || {}).id;
    state.target.kernel = (targets.filter(function (k) { return k.id !== state.source.kernel; })[0] || targets[0] || {}).id;

    function kernelOf(sideName) { return registry.get(state[sideName].kernel); }

    function resetSide(sideName) {
      var k = kernelOf(sideName);
      var s = state[sideName];
      s.tuning = k.tunings[0].id;
      s.capo = 0;
      if (sideName === "target") {
        s.style = k.styles[0].id;
        s.maxFret = k.frets.default;
        s.stringPitches = {};
      }
    }

    function tuningOf(sideName) {
      return registry.tuningOf(kernelOf(sideName), state[sideName].tuning);
    }

    /* ---------- control panels ---------- */

    function buildSource() {
      var k = kernelOf("source");
      var host = $("source-controls");
      host.innerHTML = "";

      var kSel = select(sources.map(function (x) { return { value: x.id, label: x.name }; }), k.id);
      kSel.addEventListener("change", function () {
        state.source.kernel = this.value;
        resetSide("source");
        buildSource();
        updateHeadings();
      });
      host.appendChild(field("srcKernel", "Instrument", kSel));

      var tSel = select(k.tunings.map(function (t) { return { value: t.id, label: t.name }; }), state.source.tuning);
      tSel.addEventListener("change", function () { state.source.tuning = this.value; });
      host.appendChild(field("srcTuning", "Tuning", tSel));

      if (k.capo) {
        var capo = number(state.source.capo, 0, k.capo.max);
        capo.addEventListener("input", function () { state.source.capo = +this.value || 0; });
        host.appendChild(field("srcCapo", k.capo.label, capo));
      }
    }

    function buildTarget() {
      var k = kernelOf("target");
      var host = $("target-controls");
      host.innerHTML = "";

      var kSel = select(targets.map(function (x) { return { value: x.id, label: x.name }; }), k.id);
      kSel.addEventListener("change", function () {
        state.target.kernel = this.value;
        resetSide("target");
        buildTarget();
        updateHeadings();
      });
      host.appendChild(field("tgtKernel", "Instrument", kSel));

      var tSel = select(k.tunings.map(function (t) { return { value: t.id, label: t.name }; }), state.target.tuning);
      tSel.addEventListener("change", function () {
        state.target.tuning = this.value;
        state.target.stringPitches = {};
        buildTarget();
        updateHeadings();
      });
      host.appendChild(field("tgtTuning", "Tuning", tSel));

      if (k.capo) {
        var capo = number(state.target.capo, 0, k.capo.max);
        capo.addEventListener("input", function () { state.target.capo = +this.value || 0; });
        host.appendChild(field("tgtCapo", k.capo.label, capo));
      }

      // Any string the kernel says can be retuned on its own gets its own menu.
      tuningOf("target").strings.forEach(function (s, i) {
        if (!s.options || !s.options.length) return;
        var current = state.target.stringPitches[i] === undefined ? s.pitch : state.target.stringPitches[i];
        var sel = select(s.options.map(function (o) { return { value: o.pitch, label: o.name }; }), current);
        sel.addEventListener("change", function () { state.target.stringPitches[i] = +this.value; });
        host.appendChild(field("tgtString" + i, s.optionLabel || (s.label + " string"), sel));
      });

      var style = select(k.styles.map(function (s) { return { value: s.id, label: s.name }; }), state.target.style);
      style.addEventListener("change", function () { state.target.style = this.value; });
      host.appendChild(field("tgtStyle", "Melody bias", style));

      var frets = number(state.target.maxFret, 1, k.frets.max);
      frets.addEventListener("input", function () { state.target.maxFret = +this.value || k.frets.default; });
      host.appendChild(field("tgtMaxFret", "Highest fret to use", frets));
    }

    function buildOutputControls() {
      var host = $("output-controls");
      host.innerHTML = "";

      var tr = number(state.transpose, -24, 24);
      tr.addEventListener("input", function () { state.transpose = +this.value || 0; });
      host.appendChild(field("transpose", "Transpose, semitones", tr));

      var wrap = number(state.wrap, 16, 200);
      wrap.addEventListener("input", function () {
        state.wrap = +this.value || 58;
        state.wrapTouched = true;
      });
      host.appendChild(field("wrap", "Line length", wrap));

      // Takes effect straight away: it only changes what is shown, not the
      // conversion, so there is nothing to set up before pressing Convert.
      var keep = el("input", { type: "checkbox", id: "lyrics" });
      keep.checked = state.lyrics;
      keep.addEventListener("change", function () {
        state.lyrics = this.checked;
        if (out.textContent.indexOf("|") >= 0) run();
      });
      host.appendChild(el("div", { "class": "field check" }, [
        keep,
        el("label", { "for": "lyrics", text: "Keep lyrics and chord names" })
      ]));
    }

    function updateHeadings() {
      var sk = kernelOf("source");
      var tk = kernelOf("target");
      $("in-heading").textContent = sk.short + " tab in";
      $("out-heading").textContent = tk.short + " tab out, " + tuningOf("target").name;
    }

    /* ---------- line length that fits the screen ---------- */

    function fitLineLength() {
      var probe = el("span", { text: "0123456789" });
      probe.style.position = "absolute";
      probe.style.visibility = "hidden";
      probe.style.whiteSpace = "pre";
      probe.style.font = window.getComputedStyle(out).font;
      document.body.appendChild(probe);
      var charWidth = probe.getBoundingClientRect().width / 10;
      document.body.removeChild(probe);
      if (!charWidth) return false;

      var cs = window.getComputedStyle(out);
      var inner = out.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      var fits = Math.floor(inner / charWidth) - 5; // room for the label and closing bar
      var next = Math.max(24, Math.min(58, fits));
      if (state.wrap === next) return false;
      state.wrap = next;
      if ($("wrap")) $("wrap").value = String(next);
      return true;
    }

    /* ---------- running ---------- */

    function options() {
      return {
        source: { kernel: state.source.kernel, tuning: state.source.tuning, capo: state.source.capo },
        target: {
          kernel: state.target.kernel,
          tuning: state.target.tuning,
          capo: state.target.capo,
          style: state.target.style,
          maxFret: state.target.maxFret,
          stringPitches: state.target.stringPitches
        },
        transpose: state.transpose,
        lyrics: state.lyrics,
        wrap: state.wrap
      };
    }

    function run() {
      var rep = $("report");
      var text = $("input").value;
      if (!engine.blockify(text).length) {
        out.textContent = "No tab lines found. Each string needs its own line of dashes and fret numbers.";
        rep.innerHTML = "";
        return;
      }

      var result;
      try {
        result = engine.convert(text, options());
      } catch (err) {
        out.textContent = "Could not convert: " + err.message;
        rep.innerHTML = "";
        return;
      }

      out.textContent = result.tab || "Nothing landed on the neck. Try Fit to range.";

      var analytics = window.TabShop && window.TabShop.analytics;
      if (analytics && result.report.notes > 0) {
        analytics.recordConversion(
          result.source.kernel,
          result.target.kernel,
          registry.get(result.source.kernel).short,
          kernelOf("target").short
        );
      }

      var tk = kernelOf("target");
      var r = result.report;
      var items = [r.notes + " notes read, " + r.chords + " columns stacked as chords"];
      if (state.transpose) items.push("transposed " + (state.transpose > 0 ? "up " : "down ") + Math.abs(state.transpose) + " semitones");
      if (state.target.capo) items.push("fret numbers are relative to a capo at " + state.target.capo);
      if (r.octave) items.push(flag(r.octave + " notes moved by an octave to fit the neck"));
      if (r.bends) items.push(flag(r.bends + " bends written as slides"));
      if (r.dropped) items.push(flag(r.dropped + " notes dropped: more voices than " + tk.short.toLowerCase() + " strings, or out of reach"));
      if (r.oddBlocks) items.push(flag(r.oddBlocks + " blocks did not have one line per string; check the input instrument and tuning"));
      rep.innerHTML = "<ul><li>" + items.join("</li><li>") + "</li></ul>";
    }

    function flag(text) {
      return '<span class="flag">' + text + "</span>";
    }

    /* ---------- wiring ---------- */

    resetSide("source");
    resetSide("target");
    buildSource();
    buildTarget();
    buildOutputControls();
    updateHeadings();

    $("convert").addEventListener("click", run);

    $("fit").addEventListener("click", function () {
      var shift = engine.fitOctave($("input").value, options());
      state.transpose = shift + (((state.transpose % 12) + 12) % 12);
      $("transpose").value = String(state.transpose);
      run();
    });

    $("copy").addEventListener("click", function () {
      var btn = this;
      var reset = function (msg) {
        btn.textContent = msg;
        setTimeout(function () { btn.textContent = "Copy tab"; }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(out.textContent).then(function () { reset("Copied"); }, function () { reset("Select the tab and copy it"); });
      } else {
        reset("Select the tab and copy it");
      }
    });

    $("example").addEventListener("click", function () {
      var k = kernelOf("source");
      if (!k.example) return;
      state.source.tuning = k.tunings[0].id;
      buildSource();
      $("input").value = k.example.join("\n");
      run();
    });

    var resizeTimer = null;
    window.addEventListener("resize", function () {
      if (state.wrapTouched) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (fitLineLength() && out.textContent.indexOf("|") >= 0) run();
      }, 150);
    });

    var analyticsAtLoad = window.TabShop && window.TabShop.analytics;
    if (analyticsAtLoad && analyticsAtLoad.showRanking) {
      var pairs = [];
      registry.sources().forEach(function (from) {
        registry.targets().forEach(function (to) {
          pairs.push({
            path: analyticsAtLoad.pairPath(from.id, to.id),
            label: analyticsAtLoad.pairTitle(from.short, to.short)
          });
        });
      });
      analyticsAtLoad.showRanking(pairs);
    }

    fitLineLength();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (!state.wrapTouched) fitLineLength();
      });
    }
  }

  return { init: init };
});
