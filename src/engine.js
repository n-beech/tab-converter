/*
 * The engine. Reads tab for a source kernel, writes tab for a target kernel.
 *
 * Nothing here knows what a banjo is. It reads fret numbers into pitches using
 * the source kernel's tuning, then looks for the cheapest way to lay those
 * pitches out on the target kernel's strings.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./registry.js"));
  } else {
    root.TabShop = root.TabShop || {};
    root.TabShop.engine = factory(root.TabShop.registry);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (registry) {
  "use strict";

  var NOTES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var ART = "hpbrs/\\~^";
  var MAX_GAP = 16;

  function noteToMidi(token) {
    var m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(String(token).trim());
    if (!m) return null;
    var v = NOTES[m[1].toUpperCase()];
    if (m[2] === "#") v += 1;
    if (m[2] === "b") v -= 1;
    return v + (parseInt(m[3], 10) + 1) * 12;
  }

  /* ---------- reading tab ---------- */

  function isTabLine(line) {
    if ((line.match(/-/g) || []).length < 4) return false;
    var body = line.replace(/^\s*[A-Ga-g][#b]?\s*/, "");
    var ok = (body.match(/[-0-9|hpbrsxX/\\~^().*\s]/g) || []).length;
    return ok / Math.max(body.length, 1) > 0.9;
  }

  function blockify(text) {
    var lines = String(text).replace(/[\u2013\u2014]/g, "-").split(/\r?\n/);
    var blocks = [];
    var cur = [];
    for (var i = 0; i < lines.length; i++) {
      if (isTabLine(lines[i])) {
        cur.push(lines[i]);
      } else {
        if (cur.length) blocks.push(cur);
        cur = [];
      }
    }
    if (cur.length) blocks.push(cur);
    return blocks;
  }

  function bodyOf(line) {
    var m = /^(\s*[A-Ga-g][#b]?\s*\|?)/.exec(line);
    return line.slice(m ? m[1].length : 0);
  }

  function eventsOf(line) {
    var body = bodyOf(line);
    var out = [];
    var re = /\d+/g;
    var m;
    while ((m = re.exec(body)) !== null) {
      var after = body.charAt(m.index + m[0].length);
      out.push({
        col: m.index,
        fret: parseInt(m[0], 10),
        width: m[0].length,
        art: ART.indexOf(after) >= 0 ? after : ""
      });
    }
    return out;
  }

  /* ---------- resolving options against kernels ---------- */

  function side(spec, role) {
    spec = spec || {};
    var kernel = registry.need(spec.kernel, role);
    var tuning = registry.tuningOf(kernel, spec.tuning);
    var capo = clamp(spec.capo || 0, 0, kernel.capo ? kernel.capo.max : 0);
    var maxFret = clamp(
      spec.maxFret === undefined ? kernel.frets.default : spec.maxFret,
      1,
      kernel.frets.max
    );
    var style = role === "target" ? registry.styleOf(kernel, spec.style) : null;

    // A retuned single string, such as a spiked fifth, overrides its pitch.
    var overrides = spec.stringPitches || {};
    var strings = tuning.strings.map(function (s, i) {
      var pitch = Object.prototype.hasOwnProperty.call(overrides, i) ? overrides[i] : s.pitch;
      var capoed = s.capoed === false ? false : true;
      var limit = s.maxFret === undefined ? maxFret : Math.min(s.maxFret, maxFret);
      return {
        label: s.label,
        base: pitch + (capoed ? capo : 0),
        limit: limit,
        penalty: s.penalty || null,
        stylePenalty: style && style.penalties ? (style.penalties[i] || 0) : 0
      };
    });

    return {
      kernel: kernel,
      tuning: tuning,
      capo: capo,
      maxFret: maxFret,
      style: style,
      strings: strings
    };
  }

  function clamp(n, lo, hi) {
    n = +n;
    if (isNaN(n)) n = lo;
    return Math.max(lo, Math.min(hi, n));
  }

  function rangeOf(strings) {
    var lo = Infinity;
    var hi = -Infinity;
    strings.forEach(function (s) {
      if (s.base < lo) lo = s.base;
      if (s.base + s.limit > hi) hi = s.base + s.limit;
    });
    return { lo: lo, hi: hi };
  }

  /* ---------- placing pitches ---------- */

  function candidates(pitch, strings) {
    var out = [];
    for (var i = 0; i < strings.length; i++) {
      var s = strings[i];
      var fret = pitch - s.base;
      if (fret < 0 || fret > s.limit) continue;
      var pen = s.penalty
        ? (fret === 0 ? s.penalty.open : s.penalty.fretted)
        : s.stylePenalty;
      out.push({ str: i, fret: fret, pen: pen });
    }
    return out;
  }

  function cost(cand, prevFret) {
    var move = prevFret === null ? 0 : Math.abs(cand.fret - prevFret);
    return move * 0.8 + cand.fret * 0.2 + (cand.fret === 0 ? -0.8 : 0) + cand.pen;
  }

  function placeColumn(group, prevFret, target, report) {
    var range = rangeOf(target.strings);
    var notes = group.slice().sort(function (a, b) { return b.pitch - a.pitch; });
    var lists = [];

    for (var i = 0; i < notes.length; i++) {
      var p = notes[i].pitch;
      var shifted = 0;
      var cs = candidates(p, target.strings);
      while (!cs.length && p < range.lo && shifted < 4) { p += 12; shifted++; cs = candidates(p, target.strings); }
      while (!cs.length && p > range.hi && shifted > -4) { p -= 12; shifted--; cs = candidates(p, target.strings); }
      if (!cs.length) { report.dropped++; continue; }
      if (shifted !== 0) report.octave++;
      lists.push({ note: notes[i], cands: cs });
    }

    var used = [];
    for (var u = 0; u < target.strings.length; u++) used.push(false);

    var best = null;
    (function search(idx, chosen, total) {
      if (best !== null && total >= best.total) return;
      if (idx === lists.length) { best = { total: total, picks: chosen.slice() }; return; }
      var cs = lists[idx].cands.slice().sort(function (a, b) {
        return cost(a, prevFret) - cost(b, prevFret);
      });
      var any = false;
      for (var k = 0; k < cs.length; k++) {
        if (used[cs[k].str]) continue;
        any = true;
        used[cs[k].str] = true;
        chosen.push({ note: lists[idx].note, cand: cs[k] });
        search(idx + 1, chosen, total + cost(cs[k], prevFret));
        chosen.pop();
        used[cs[k].str] = false;
      }
      if (!any) search(idx + 1, chosen, total + 3);
    })(0, [], 0);

    if (best === null) return [];
    if (best.picks.length < lists.length) report.dropped += lists.length - best.picks.length;
    return best.picks;
  }

  /* ---------- the conversion ---------- */

  function sourcePitches(text, source, transpose) {
    var out = [];
    blockify(text).forEach(function (block) {
      block.forEach(function (line, si) {
        if (si >= source.strings.length) return;
        eventsOf(line).forEach(function (ev) {
          out.push(source.strings[si].base + ev.fret + (transpose || 0));
        });
      });
    });
    return out;
  }

  function fitOctave(text, options) {
    var source = side((options || {}).source, "source");
    var target = side((options || {}).target, "target");
    var pitches = sourcePitches(text, source, 0);
    if (!pitches.length) return 0;
    var range = rangeOf(target.strings);
    var best = 0;
    var bestScore = -1;
    [-24, -12, 0, 12, 24].forEach(function (shift) {
      var n = 0;
      for (var i = 0; i < pitches.length; i++) {
        var p = pitches[i] + shift;
        if (p >= range.lo && p <= range.hi) n++;
      }
      if (n > bestScore) { bestScore = n; best = shift; }
    });
    return best;
  }

  function repeat(ch, n) {
    var s = "";
    for (var i = 0; i < n; i++) s += ch;
    return s;
  }

  function convert(text, options) {
    options = options || {};
    var source = side(options.source, "source");
    var target = side(options.target, "target");
    var transpose = +options.transpose || 0;
    var wrap = clamp(options.wrap === undefined ? 58 : options.wrap, 16, 400);

    var report = { notes: 0, chords: 0, octave: 0, bends: 0, dropped: 0, oddBlocks: 0 };
    var stanzas = [];
    var prevFret = null;

    blockify(text).forEach(function (block) {
      if (block.length !== source.strings.length) report.oddBlocks++;

      var byCol = {};
      block.forEach(function (line, si) {
        if (si >= source.strings.length) return;
        eventsOf(line).forEach(function (ev) {
          (byCol[ev.col] = byCol[ev.col] || []).push({
            pitch: source.strings[si].base + ev.fret + transpose,
            art: ev.art,
            width: ev.width
          });
        });
      });

      var cols = Object.keys(byCol).map(Number).sort(function (a, b) { return a - b; });
      if (!cols.length) return;

      var slots = [];
      cols.forEach(function (col, ci) {
        var group = byCol[col];
        if (group.length > 1) report.chords++;
        report.notes += group.length;

        var picks = placeColumn(group, prevFret, target, report);
        var tokens = target.strings.map(function () { return ""; });
        var handFret = null;

        picks.forEach(function (p) {
          var art = p.note.art;
          if (art === "b" || art === "^") { art = "/"; report.bends++; }
          tokens[p.cand.str] = String(p.cand.fret) + art;
          var s = target.strings[p.cand.str];
          if (!s.penalty && p.cand.fret > 0 && (handFret === null || p.cand.fret > handFret)) {
            handFret = p.cand.fret;
          }
        });
        if (handFret !== null) prevFret = handFret;

        var width = 0;
        tokens.forEach(function (t) { if (t.length > width) width = t.length; });
        if (!width) return;

        var inWidth = 0;
        group.forEach(function (g) {
          var w = g.width + (g.art ? 1 : 0);
          if (w > inWidth) inWidth = w;
        });
        // Keep the source's distance from this note to the next, so rhythm
        // reads the same. A wider target token eats into the gap, never
        // below one dash; very long rests are capped to keep lines short.
        var nextCol = ci + 1 < cols.length ? cols[ci + 1] : col + inWidth + 2;
        var gap = Math.max(1, Math.min(MAX_GAP, nextCol - col - width));

        slots.push({ tokens: tokens, width: width, gap: gap });
      });

      if (slots.length) stanzas.push(slots);
    });

    var labels = target.strings.map(function (s) { return s.label; });
    var labelWidth = labels.reduce(function (w, l) { return Math.max(w, l.length); }, 0);
    var lines = [];

    stanzas.forEach(function (slots) {
      var rows = labels.map(function () { return ""; });
      var used = 0;
      function flush() {
        if (!used) return;
        for (var i = 0; i < labels.length; i++) {
          lines.push(labels[i] + repeat(" ", labelWidth - labels[i].length) + "|-" + rows[i] + "|");
        }
        lines.push("");
        rows = labels.map(function () { return ""; });
        used = 0;
      }
      slots.forEach(function (s) {
        if (used + s.width + s.gap > wrap) flush();
        for (var i = 0; i < labels.length; i++) {
          var t = s.tokens[i] || "";
          rows[i] += t + repeat("-", s.width - t.length + s.gap);
        }
        used += s.width + s.gap;
      });
      flush();
    });

    return {
      tab: lines.join("\n").replace(/\n+$/, ""),
      report: report,
      source: { kernel: source.kernel.id, tuning: source.tuning.id },
      target: { kernel: target.kernel.id, tuning: target.tuning.id, labels: labels }
    };
  }

  return {
    noteToMidi: noteToMidi,
    isTabLine: isTabLine,
    blockify: blockify,
    eventsOf: eventsOf,
    convert: convert,
    fitOctave: fitOctave,
    resolveSide: side
  };
});
