import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { registry, engine } = require("../src/index.js");
const analytics = require("../src/analytics.js");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("  ok   " + name);
  } catch (err) {
    console.error("  FAIL " + name);
    console.error("       " + err.message);
    process.exitCode = 1;
  }
}

const GUITAR = registry.get("guitar").example.join("\n");
const BANJO = registry.get("banjo5").example.join("\n");

const toBanjo = {
  source: { kernel: "guitar", tuning: "standard" },
  target: { kernel: "banjo5", tuning: "openg", style: "claw" }
};
const toGuitar = {
  source: { kernel: "banjo5", tuning: "openg" },
  target: { kernel: "guitar", tuning: "standard", style: "even" }
};

const frets = (tab) => (tab.match(/\d+/g) || []).map(Number);
const rows = (tab) => tab.split("\n").filter(Boolean);

console.log("registry");

test("kernels declare their roles", () => {
  assert.ok(registry.sources().length >= 1);
  assert.ok(registry.targets().length >= 1);
});

test("an unknown kernel is refused by name", () => {
  assert.throws(() => registry.need("dulcimer"), /no kernel registered/);
});

test("a kernel missing a required field is refused", () => {
  assert.throws(() => registry.register({ id: "broken", name: "Broken", roles: { source: true } }), /at least one tuning/);
  assert.throws(() => registry.register({ id: "roleless", name: "No role", roles: {}, tunings: [] }), /source, a target/);
});

test("a target kernel must define at least one style", () => {
  assert.throws(() => registry.register({
    id: "styleless",
    name: "No style",
    roles: { target: true },
    tunings: [{ id: "t", name: "T", strings: [{ label: "a", pitch: 60 }, { label: "b", pitch: 55 }] }]
  }), /needs at least one style/);
});

test("an unknown tuning falls back to the kernel's first", () => {
  const k = registry.get("banjo5");
  assert.equal(registry.tuningOf(k, "nonsense").id, k.tunings[0].id);
});

console.log("note names");

test("middle C is 60", () => assert.equal(engine.noteToMidi("C4"), 60));

test("accidentals shift by a semitone", () => {
  assert.equal(engine.noteToMidi("Bb3"), 58);
  assert.equal(engine.noteToMidi("A#3"), 58);
});

console.log("parsing");

test("six tab lines form one block", () => {
  const blocks = engine.blockify(GUITAR);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].length, 6);
});

test("prose between blocks separates them", () => {
  assert.equal(engine.blockify(GUITAR + "\n\nsecond time\n\n" + GUITAR).length, 2);
});

test("two-digit frets read as one number", () => {
  assert.deepEqual(engine.eventsOf("e|--12--3--|").map((e) => e.fret), [12, 3]);
});

test("articulations attach to the note before them", () => {
  const evs = engine.eventsOf("G|--5h7--9b--|");
  assert.equal(evs[0].art, "h");
  assert.equal(evs[2].art, "b");
});

test("notation lines drawn with spaced dashes are not strings", () => {
  for (const line of ["   Riff A- - - - - - - - - |", "  Pm- - - - - - |", "  G5        |-1- - - - - -|", "|- - - - - - - - - - -|"]) {
    assert.equal(engine.isTabLine(line), false, line);
  }
  const blocks = engine.blockify("        Riff A- - - - - - - |\n" + GUITAR);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].length, 6);
});

test("words after the last bar are dropped, not read as frets", () => {
  const line = "B|--3--5--|--7-----| Play Riff B 4X";
  assert.equal(engine.isTabLine(line), true);
  assert.deepEqual(engine.eventsOf(line).map((e) => e.fret), [3, 5, 7]);
});

test("a few words inside a string line are allowed", () => {
  assert.equal(engine.isTabLine("| G|---------------|-let ring--------|---------|"), true);
});

test("bar-first labels and repeat dots are string lines", () => {
  for (const line of ["| e|--0--2--|", "|-e|--0--2--|", "|E-||--0--||", "G||o-4-4-4-o||", "|---0---3---|"]) {
    assert.equal(engine.isTabLine(line), true, line);
  }
});

test("notes on a line without a closing bar are kept", () => {
  assert.deepEqual(engine.eventsOf("e|-0h2p0-----").map((e) => e.fret), [0, 2, 0]);
});

test("lyrics with dashes are not tab", () => {
  assert.equal(engine.isTabLine("Down the road -- and over the hill -- we go"), false);
});

console.log("guitar to banjo");

test("output has one row per target string, labelled in order", () => {
  const { tab } = engine.convert(GUITAR, toBanjo);
  assert.deepEqual(rows(tab).map((l) => l[0]), ["D", "B", "G", "D", "g"]);
});

test("every row is the same width", () => {
  assert.equal(new Set(rows(engine.convert(GUITAR, toBanjo).tab).map((r) => r.length)).size, 1);
});

test("no fret exceeds the configured maximum", () => {
  const { tab } = engine.convert(GUITAR, { ...toBanjo, target: { ...toBanjo.target, maxFret: 7 } });
  assert.ok(frets(tab).every((f) => f <= 7));
});

test("a maximum beyond the kernel's fret count is clamped", () => {
  const { tab } = engine.convert(GUITAR, { ...toBanjo, target: { ...toBanjo.target, maxFret: 400 } });
  assert.ok(frets(tab).every((f) => f <= registry.get("banjo5").frets.max));
});

test("note spacing is kept, including a long rest", () => {
  const src = [
    "e|------------------------------|",
    "B|------------0---1-3-1-0-------|",
    "G|----2----2----------------2---|",
    "D|-0----------------------------|",
    "A|------------------------------|",
    "E|------------------------------|"
  ].join("\n");
  const toSelf = {
    source: { kernel: "guitar", tuning: "standard" },
    target: { kernel: "guitar", tuning: "standard", style: "even" },
    wrap: 200
  };
  const starts = (tab) => {
    const out = [];
    tab.split("\n").forEach((line) => {
      const re = /\d+/g;
      let m;
      while ((m = re.exec(line.slice(2))) !== null) out.push(m.index);
    });
    return out.sort((a, b) => a - b);
  };
  const steps = (cols) => cols.slice(1).map((c, i) => c - cols[i]);
  assert.deepEqual(steps(starts(engine.convert(src, toSelf).tab)), steps(starts(src)));
});

console.log("lyrics");

const SUNG = [
  "e|----------------------|",
  "B|-------------0----1---|",
  "G|--2-----2-------------|",
  "D|----------------------|",
  "A|----------------------|",
  "E|----------------------|",
  "    Home  is   the  road"
].join("\n");

const wordCols = (line) => [...line.matchAll(/\S+/g)].map((m) => m.index);
const noteCols = (tabLines) => {
  const out = new Set();
  tabLines.forEach((l) => [...l.matchAll(/\d+/g)].forEach((m) => out.add(m.index)));
  return [...out].sort((a, b) => a - b);
};

test("a lyric line under the tab is kept under it", () => {
  const out = engine.convert(SUNG, toBanjo).tab.split("\n");
  assert.equal(out.length, 6);
  assert.deepEqual(out[5].trim().split(/\s+/), ["Home", "is", "the", "road"]);
});

test("each lyric word lands under its note", () => {
  const out = engine.convert(SUNG, toBanjo).tab.split("\n");
  assert.deepEqual(wordCols(out[5]), noteCols(out.slice(0, 5)));
});

test("lyrics split with the tab when a line wraps", () => {
  const out = engine.convert(SUNG, { ...toBanjo, wrap: 16 }).tab.split("\n\n").map((s) => s.split("\n"));
  assert.ok(out.length > 1, "expected the tab to wrap");
  const words = out.map((stanza) => stanza[stanza.length - 1].trim().split(/\s+/));
  assert.deepEqual(words.flat(), ["Home", "is", "the", "road"]);
  out.forEach((stanza) => {
    assert.deepEqual(wordCols(stanza[stanza.length - 1]), noteCols(stanza.slice(0, 5)));
  });
});

test("a chord line over the tab stays over it", () => {
  const out = engine.convert("  D   A\n" + SUNG, toBanjo).tab.split("\n");
  assert.deepEqual(out[0].trim().split(/\s+/), ["D", "A"]);
  assert.deepEqual(rows(out.slice(1, 6).join("\n")).map((l) => l[0]), ["D", "B", "G", "D", "g"]);
});

test("text set apart by a blank line is left out", () => {
  const out = engine.convert("Verse one, slowly\n\n" + SUNG, toBanjo).tab;
  assert.ok(!out.includes("Verse"));
});

test("lyrics can be turned off", () => {
  const out = engine.convert(SUNG, { ...toBanjo, lyrics: false }).tab;
  assert.ok(!out.includes("Home"));
  assert.equal(out.split("\n").length, 5);
});

test("notes are counted, including the chord column", () => {
  const { report } = engine.convert(GUITAR, toBanjo);
  assert.equal(report.notes, 12);
  assert.ok(report.chords > 0);
});

test("bends are rewritten as slides", () => {
  const bend = "e|-------|\nB|-------|\nG|--7b---|\nD|-------|\nA|-------|\nE|-------|";
  const { tab, report } = engine.convert(bend, toBanjo);
  assert.equal(report.bends, 1);
  assert.ok(tab.includes("/"));
  assert.ok(!tab.includes("b"));
});

test("a bass note below the target's range is flagged", () => {
  const low = "e|-------|\nB|-------|\nG|-------|\nD|-------|\nA|-------|\nE|-0---3-|";
  assert.ok(engine.convert(low, toBanjo).report.octave > 0);
});

test("transposing up a semitone raises the fret by one", () => {
  const line = "e|-------|\nB|-------|\nG|--5----|\nD|-------|\nA|-------|\nE|-------|";
  const before = frets(engine.convert(line, toBanjo).tab)[0];
  const after = frets(engine.convert(line, { ...toBanjo, transpose: 1 }).tab)[0];
  assert.equal(after, before + 1);
});

test("a capo on the target lowers the written fret numbers", () => {
  const line = "e|-------|\nB|-------|\nG|--10---|\nD|-------|\nA|-------|\nE|-------|";
  const open = frets(engine.convert(line, toBanjo).tab)[0];
  const capoed = frets(engine.convert(line, { ...toBanjo, target: { ...toBanjo.target, capo: 2 } }).tab)[0];
  assert.equal(capoed, open - 2);
});

test("a capo on the source raises pitch exactly like transposing", () => {
  const withCapo = engine.convert(GUITAR, { ...toBanjo, source: { ...toBanjo.source, capo: 3 } });
  const withTranspose = engine.convert(GUITAR, { ...toBanjo, transpose: 3 });
  assert.equal(withCapo.tab, withTranspose.tab);
  assert.notEqual(withCapo.tab, engine.convert(GUITAR, toBanjo).tab);
});

console.log("the fifth string");

test("a capo does not cross it", () => {
  const openG = "e|-------|\nB|-------|\nG|--12---|\nD|-------|\nA|-------|\nE|-------|";
  const { tab } = engine.convert(openG, { ...toBanjo, target: { ...toBanjo.target, capo: 2 } });
  const fifth = rows(tab)[4];
  assert.ok(/0/.test(fifth), "G4 should still sit open on the fifth string: " + fifth);
});

test("a spike retunes it without touching the others", () => {
  const a = "e|-------|\nB|-------|\nG|--14---|\nD|-------|\nA|-------|\nE|-------|"; // A4
  const plain = engine.convert(a, toBanjo);
  const spiked = engine.convert(a, { ...toBanjo, target: { ...toBanjo.target, stringPitches: { 4: 69 } } });
  assert.ok(!/0/.test(rows(plain.tab)[4]), "unspiked fifth should not carry an A");
  assert.ok(/0/.test(rows(spiked.tab)[4]), "spiked fifth should carry it open");
});

console.log("other directions");

test("banjo tab converts to guitar", () => {
  const { tab, report } = engine.convert(BANJO, toGuitar);
  assert.deepEqual(rows(tab).map((l) => l[0]), ["e", "B", "G", "D", "A", "E"]);
  assert.equal(report.dropped, 0);
});

test("an instrument converts to itself unchanged in pitch", () => {
  const same = engine.convert(BANJO, {
    source: { kernel: "banjo5", tuning: "openg" },
    target: { kernel: "banjo5", tuning: "openg", style: "claw" }
  });
  assert.equal(same.report.dropped, 0);
  assert.equal(same.report.octave, 0);
});

test("a different target tuning changes the frets", () => {
  const openG = engine.convert(GUITAR, toBanjo).tab;
  const doubleC = engine.convert(GUITAR, { ...toBanjo, target: { ...toBanjo.target, tuning: "doublec" } }).tab;
  assert.notEqual(openG, doubleC);
});

test("the result names the kernels it used", () => {
  const r = engine.convert(GUITAR, toBanjo);
  assert.equal(r.source.kernel, "guitar");
  assert.equal(r.target.kernel, "banjo5");
  assert.deepEqual(r.target.labels, ["D", "B", "G", "D", "g"]);
});


console.log("the kernel set");

test("all five kernels are registered", () => {
  assert.deepEqual(
    registry.all().map((k) => k.id).sort(),
    ["banjo5", "guitar", "mandolin", "plectrum", "tenorbanjo"]
  );
});

test("every kernel's example matches its own string count", () => {
  registry.all().forEach((k) => {
    assert.ok(k.example, k.id + " has no example");
    assert.equal(k.example.length, k.tunings[0].strings.length, k.id + " example line count");
    assert.equal(engine.blockify(k.example.join("\n")).length, 1, k.id + " example is not one block");
  });
});

test("every kernel converts into every other one", () => {
  const ids = registry.all().map((k) => k.id);
  ids.forEach((from) => {
    ids.forEach((to) => {
      const r = engine.convert(registry.get(from).example.join("\n"), {
        source: { kernel: from },
        target: { kernel: to }
      });
      assert.ok(r.report.notes > 0, from + " to " + to + " read nothing");
      assert.equal(
        r.tab.split("\n").filter(Boolean).length % registry.get(to).tunings[0].strings.length,
        0,
        from + " to " + to + " produced a partial stanza"
      );
    });
  });
});

test("the Irish tenor banjo is a mandolin an octave down", () => {
  const mando = registry.tuningOf(registry.get("mandolin"), "gdae").strings.map((s) => s.pitch);
  const tenor = registry.tuningOf(registry.get("tenorbanjo"), "gdae").strings.map((s) => s.pitch);
  assert.deepEqual(tenor, mando.map((p) => p - 12));
});

test("mandolin tab written down an octave lands on the tenor banjo unchanged", () => {
  const source = registry.get("mandolin").example.join("\n");
  const tenor = engine.convert(source, {
    source: { kernel: "mandolin", tuning: "gdae" },
    target: { kernel: "tenorbanjo", tuning: "gdae", style: "even" },
    transpose: -12
  });
  assert.equal(tenor.report.octave, 0);
  assert.deepEqual(frets(tenor.tab), frets(source));
});

test("the plectrum banjo shares the five-string's top three strings", () => {
  const five = registry.tuningOf(registry.get("banjo5"), "openg").strings.slice(0, 3).map((s) => s.pitch);
  const plec = registry.tuningOf(registry.get("plectrum"), "cgbd").strings.slice(0, 3).map((s) => s.pitch);
  assert.deepEqual(plec, five);
});

test("the four-string kernels have no drone string", () => {
  ["tenorbanjo", "plectrum", "mandolin"].forEach((id) => {
    registry.get(id).tunings.forEach((t) => {
      t.strings.forEach((s) => {
        assert.notEqual(s.capoed, false, id + "/" + t.id + " has an uncapoed string");
        assert.ok(!s.penalty, id + "/" + t.id + " has a drone cost");
      });
    });
  });
});

test("a capo is honoured on every kernel that declares one", () => {
  registry.targets().forEach((k) => {
    if (!k.capo) return;
    const src = registry.get("guitar").example.join("\n");
    const open = engine.convert(src, { source: { kernel: "guitar" }, target: { kernel: k.id } });
    const capoed = engine.convert(src, { source: { kernel: "guitar" }, target: { kernel: k.id, capo: 2 } });
    assert.notEqual(open.tab, capoed.tab, k.id + " ignored its capo");
  });
});


console.log("analytics");

test("analytics is off until a code is configured", () => {
  assert.equal(analytics.config.code, "");
});

test("a pairing becomes a stable event path", () => {
  assert.equal(analytics.pairPath("guitar", "banjo5"), "convert/guitar-to-banjo5");
  assert.equal(analytics.pairTitle("Guitar", "Banjo"), "Guitar to Banjo");
});

test("every registered pairing produces a distinct path", () => {
  const ids = registry.all().map((k) => k.id);
  const paths = new Set();
  ids.forEach((from) => ids.forEach((to) => paths.add(analytics.pairPath(from, to))));
  assert.equal(paths.size, ids.length * ids.length);
});

test("do-not-track is honoured in all its spellings", () => {
  assert.ok(analytics.doNotTrack({ doNotTrack: "1" }, {}));
  assert.ok(analytics.doNotTrack({ doNotTrack: "yes" }, {}));
  assert.ok(analytics.doNotTrack({}, { doNotTrack: "1" }));
  assert.ok(analytics.doNotTrack({ msDoNotTrack: "1" }, {}));
  assert.ok(analytics.doNotTrack({ globalPrivacyControl: true }, {}));
  assert.ok(!analytics.doNotTrack({}, {}));
  assert.ok(!analytics.doNotTrack({ doNotTrack: "0" }, {}));
});

test("formatted counts parse back to numbers", () => {
  assert.equal(analytics.parseCount("12,345"), 12345);
  assert.equal(analytics.parseCount("1 234"), 1234);
  assert.equal(analytics.parseCount(7), 7);
  assert.equal(analytics.parseCount(null), 0);
  assert.equal(analytics.parseCount("none"), 0);
});

test("ranking sorts by count and drops empties", () => {
  const top = analytics.rank({ a: "1,200", b: "80", c: "0", d: 900 });
  assert.deepEqual(top.map((e) => e.pair), ["a", "d", "b"]);
  assert.equal(top[0].count, 1200);
});

test("ranking is capped and ties break by name", () => {
  const top = analytics.rank({ b: 5, a: 5, c: 9 }, 2);
  assert.deepEqual(top.map((e) => e.pair), ["c", "a"]);
});

test("bumping a count leaves the original alone", () => {
  const before = { x: 1 };
  const after = analytics.bump(before, "x");
  assert.equal(before.x, 1);
  assert.equal(after.x, 2);
  assert.equal(analytics.bump({}, "new").new, 1);
});

console.log("range fitting");

test("a part that already fits needs no shift", () => {
  const mid = "e|-------|\nB|--0-3--|\nG|-0-----|\nD|-------|\nA|-------|\nE|-------|";
  assert.equal(engine.fitOctave(mid, toBanjo), 0);
});

test("a bass-register part is shifted up", () => {
  const low = "e|-------|\nB|-------|\nG|-------|\nD|-------|\nA|-0-3---|\nE|-1---3-|";
  assert.ok(engine.fitOctave(low, toBanjo) > 0);
});

test("empty input is safe", () => {
  const { tab, report } = engine.convert("just a sentence, no tab here", toBanjo);
  assert.equal(tab, "");
  assert.equal(report.notes, 0);
  assert.equal(engine.fitOctave("", toBanjo), 0);
});

console.log("\n" + passed + " passed");
