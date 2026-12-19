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
  var MAX_NOTES = 2;

  function noteToMidi(token) {
    var m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(String(token).trim());
    if (!m) return null;
    var v = NOTES[m[1].toUpperCase()];
    if (m[2] === "#") v += 1;
    if (m[2] === "b") v -= 1;
    return v + (parseInt(m[3], 10) + 1) * 12;
  }

  /* ---------- reading tab ---------- */

  /*
   * Words written after a line's last bar ("|  Play Riff D 5X") are a note to
   * the reader, not part of the string: drop them, so they neither stop the
   * line counting as tab nor get read as frets.
   */
  function trimTail(line) {
    var m = /\|([^|]*)$/.exec(line);
    if (m && /[A-Za-z]{2,}/.test(m[1]) && !/--/.test(m[1])) return line.slice(0, m.index + 1);
    return line;
  }

  /*
   * A string line starts with its label or a bar ("e|", "| e|", "|-e|",
   * "e||", "|---"). Notation lines drawn with spaced-out dashes
   * ("Riff A- - - -|", "Pm- - - |", "|-1- - -|") are not strings. A few
   * words inside a line ("-Play last--") are allowed.
   */
  var TAB_START = /^\s*(\|[\s-]?)?([A-Ga-g][#b]?\s*)?[|-]/;

  function isTabLine(line) {
    line = trimTail(line);
    if ((line.match(/-/g) || []).length < 4) return false;
    if (!TAB_START.test(line)) return false;
    if (/- -/.test(line) && !/--/.test(line)) return false; // dashes spaced out: notation, not a string
    var body = line.replace(/^\s*(\|[\s-]?)?[A-Ga-g][#b]?\s*/, "");
    var ok = (body.match(/[-0-9|hpbrsxXo/\\~^().*\s]/g) || []).length;
    return ok / Math.max(body.length, 1) > 0.85;
  }

  function lineKind(line) {
    if (!/\S/.test(line)) return "blank";
    return isTabLine(line) ? "tab" : "text";
  }

  /*
   * Tab blocks, each with the text lines written right against it: lyrics or
   * chord names under or over the strings. A blank line ends that text, and
   * at most MAX_NOTES lines on each side are taken, so prose stays prose.
   */
  function sections(text) {
    var lines = String(text).replace(/[\u2013\u2014]/g, "-").split(/\r?\n/);
    var kinds = lines.map(lineKind);
    var claimed = [];
    var out = [];
    var i = 0;
    while (i < lines.length) {
      if (kinds[i] !== "tab") { i++; continue; }
      var start = i;
      while (i < lines.length && kinds[i] === "tab") i++;
      var sec = { lines: lines.slice(start, i), above: [], below: [] };
      for (var a = start - 1; a >= 0 && start - a <= MAX_NOTES && kinds[a] === "text" && !claimed[a]; a--) {
        sec.above.unshift(lines[a]);
        claimed[a] = true;
      }
      for (var b = i; b < lines.length && b - i < MAX_NOTES && kinds[b] === "text"; b++) {
        sec.below.push(lines[b]);
        claimed[b] = true;
      }
      out.push(sec);
    }
    return out;
  }

  function blockify(text) {
    return sections(text).map(function (s) { return s.lines; });
  }

  function bodyOf(line) {
    var m = /^(\s*[A-Ga-g][#b]?\s*\|?)/.exec(line);
    return line.slice(m ? m[1].length : 0);
  }

  function eventsOf(line) {
    var body = bodyOf(trimTail(line));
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

  /* ---------- lyrics and other text beside the tab ---------- */

  // Each word keeps its place relative to the note at or before it in the
  // source; a word between two notes on one output line keeps its share of
  // the distance between them. prefix is the width of the source's "e|".
  function placeWords(line, prefix, slots) {
    var out = [];
    var re = /\S+/g;
    var m;
    while ((m = re.exec(line)) !== null) {
      var col = m.index - prefix;
      var k = -1;
      for (var j = 0; j < slots.length && slots[j].srcCol <= col; j++) k = j;
      var anchor = slots[k < 0 ? 0 : k];
      var off = col - anchor.srcCol;
      var next = k >= 0 ? slots[k + 1] : null;
      if (next && next.group === anchor.group) {
        off = Math.round(off * (next.pos - anchor.pos) / (next.srcCol - anchor.srcCol));
      }
      out.push({ text: m[0], group: anchor.group, pos: anchor.pos + off });
    }
    return out;
  }

  // Words in order, each at its column or just after the word before it.
  function renderWords(words, bodyStart) {
    var s = "";
    words.forEach(function (w) {
      var col = Math.max(0, bodyStart + w.pos, s.length ? s.length + 1 : 0);
      s += repeat(" ", col - s.length) + w.text;
    });
    return s;
  }

  function convert(text, options) {
    options = options || {};
    var source = side(options.source, "source");
    var target = side(options.target, "target");
    var transpose = +options.transpose || 0;
    var wrap = clamp(options.wrap === undefined ? 58 : options.wrap, 16, 400);

    var report = { notes: 0, chords: 0, octave: 0, bends: 0, dropped: 0, oddBlocks: 0 };
    var keepText = options.lyrics !== false;
    var stanzas = [];
    var prevFret = null;

    sections(text).forEach(function (sec) {
      var block = sec.lines;
      var above = keepText ? sec.above : [];
      var below = keepText ? sec.below : [];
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
      if (!cols.length) {
        if (above.length || below.length) stanzas.push({ slots: [], above: above, below: below, prefix: 0 });
        return;
      }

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

        slots.push({ tokens: tokens, width: width, gap: gap, srcCol: col });
      });

      if (slots.length || above.length || below.length) {
        stanzas.push({ slots: slots, above: above, below: below, prefix: block[0].length - bodyOf(block[0]).length });
      }
    });

    var labels = target.strings.map(function (s) { return s.label; });
    var labelWidth = labels.reduce(function (w, l) { return Math.max(w, l.length); }, 0);
    var bodyStart = labelWidth + 2; // label, bar and the leading dash
    var lines = [];

    stanzas.forEach(function (st) {
      var slots = st.slots;
      if (!slots.length) {
        st.above.concat(st.below).forEach(function (l) { lines.push(l.replace(/\s+$/, "")); });
        lines.push("");
        return;
      }

      // Lay the slots out into output lines first, so text can follow them.
      var groups = [];
      var g = { slots: [], used: 0 };
      slots.forEach(function (s) {
        if (g.used && g.used + s.width + s.gap > wrap) { groups.push(g); g = { slots: [], used: 0 }; }
        s.group = groups.length;
        s.pos = g.used;
        g.slots.push(s);
        g.used += s.width + s.gap;
      });
      groups.push(g);

      var aboveWords = st.above.map(function (l) { return placeWords(l, st.prefix, slots); });
      var belowWords = st.below.map(function (l) { return placeWords(l, st.prefix, slots); });

      groups.forEach(function (grp, gi) {
        function textLines(perLine) {
          perLine.forEach(function (words) {
            var s = renderWords(words.filter(function (w) { return w.group === gi; }), bodyStart);
            if (s) lines.push(s);
          });
        }
        textLines(aboveWords);
        for (var i = 0; i < labels.length; i++) {
          var row = "";
          grp.slots.forEach(function (s) {
            var t = s.tokens[i] || "";
            row += t + repeat("-", s.width - t.length + s.gap);
          });
          lines.push(labels[i] + repeat(" ", labelWidth - labels[i].length) + "|-" + row + "|");
        }
        textLines(belowWords);
        lines.push("");
      });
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
