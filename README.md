# tab-converter

Converts tab between fretted instruments. Reads fret numbers back into pitches, then looks for the cheapest way to play those pitches on a different neck. Runs entirely in the browser: no build step, no dependencies, no network calls.

Guitar in, five-string banjo out is the pairing it was written for. The engine itself is instrument-agnostic, so every kernel works in either direction and any pair can be selected.

| kernel | strings | default tuning | other tunings |
| --- | --- | --- | --- |
| Guitar | 6 | EADGBE | drop D, open G, open D, DADGAD |
| Banjo, five string | 5 | open G, gDGBD | double C, sawmill, open D |
| Banjo, Irish tenor | 4 | Irish, GDAE | standard tenor CGDA, GDAD |
| Banjo, plectrum | 4 | CGBD | Chicago DGBE, open D DGBD |
| Mandolin | 4 courses | GDAE | cross G, cross A, open G |

## Kernels

An instrument is a plain data object registered with `src/registry.js`. The engine knows nothing about guitars or banjos; it only knows this shape:

```js
{
  id: "banjo5",
  name: "Banjo, five string",
  short: "Banjo",
  roles: { source: true, target: true },
  capo:  { max: 7, label: "Capo" },
  frets: { max: 22, default: 17 },
  tunings: [ /* strings, in the order the tab lines are written */ ],
  styles:  [ /* per-string cost profiles, used when the kernel is a target */ ],
  example: [ /* a short figure for the Load example button */ ]
}
```

A string can say more than its pitch:

| field | meaning |
| --- | --- |
| `capoed: false` | a capo on the neck does not cross this string, like a banjo fifth |
| `maxFret` | a per-string ceiling, for short strings |
| `penalty` | `{ open, fretted }` cost overriding the style, for drones |
| `options` | alternative pitches for this one string, like fifth-string spike positions |

## How the conversion decides

- **Pitch first.** Each fret number becomes a MIDI pitch using the source kernel's tuning and capo, then gets transposed if asked.
- **Position by cost.** Every pitch has a handful of places it could go on the target. Each candidate is scored on how far the fretting hand moves from the previous note, how high up the neck it sits, and the style's penalty for that string. Open strings get a discount.
- **Style profiles.** The banjo's clawhammer profile makes strings 1 to 3 cheap and the fourth expensive, since melody in clawhammer mostly lives on the first three. The even profile spreads notes out.
- **Drones.** A string with its own `penalty` is treated as a drone: cheap at pitch, expensive fretted, and excluded from the hand-position tracking.
- **Chords.** Notes in the same column are assigned to distinct strings by searching for the cheapest complete set. More voices than strings means the extras are dropped and counted.
- **Out of range.** Anything past the target's reach is moved by octaves and flagged. *Fit to range* does this wholesale for the whole part.
- **Bends become slides.** `b` is rewritten as `/`. Hammer-ons, pull-offs and slides carry through unchanged.

## Running it

Open `index.html` in a browser. That is the whole thing. To serve it locally:

```sh
npm run serve
```

## Tests

```sh
npm test
```

No dependencies; it runs `node tests/smoke.mjs`. Every module exports itself under node and attaches to `window.TabShop` in a browser, so the registry and engine are tested without a DOM.

A second check loads the page in headless Chrome at six viewport sizes and fails on sideways page scroll, overflowing elements, tap targets under 44px, or form fields under 16px:

```sh
npm install --save-dev puppeteer
npm run check:layout
```

Screenshots land in `shots/`, which is gitignored.

## Mobile and desktop

- Form fields are 16px on touch devices, the threshold below which iOS zooms the page when a field takes focus.
- Buttons and inputs are at least 44px tall under a coarse pointer.
- Controls reflow from three columns on a laptop to two on a phone.
- Line length defaults to whatever fits the screen, measured from the real monospace character width once webfonts have loaded. Set it yourself and it stops adjusting.
- The tab pane and the input scroll sideways on their own when a line is genuinely too long, rather than pushing the page out.

## Building the single-file version

```sh
npm run build
```

Inlines the stylesheet and every script into `dist/index.html`, for when you want one file to email or drop somewhere that cannot serve assets.

## Layout

```
index.html              markup and the panel containers
styles.css              light and dark themes
src/registry.js         kernel registration and validation
src/kernels/guitar.js   six-string guitar
src/kernels/banjo5.js   five-string banjo
src/kernels/tenorbanjo.js  Irish tenor banjo
src/kernels/plectrum.js    plectrum banjo
src/kernels/mandolin.js    mandolin
src/engine.js           reading, placement, rendering
src/analytics.js        optional counter badge and pairing events
src/ui.js               builds every control from the registry
src/index.js            node entry point
build.js                inlines everything into dist/index.html
check-layout.js         headless browser check across viewport sizes
tests/smoke.mjs         node tests for the registry and engine
```

## Privacy

The converter works entirely in your browser: the tab you paste and the tab it produces never leave your
device.

As published, the page collects nothing. `src/analytics.js` is switched off unless a GoatCounter code is set
in its `CONFIG`, and in this repository it's empty. If you set one for your own copy:

- GoatCounter counts page views, and one event per conversion naming only the two instruments
  (for example `convert/guitar-to-banjo5`). The tab itself, the tuning and the capo are never sent.
- Nothing is counted when the browser asks not to be tracked (Do Not Track or Global Privacy Control).
- If you publish a copy with a code set, say so on the page and link to GoatCounter's privacy policy.

The page is hosted on GitHub Pages, so GitHub may log visits as described in its own privacy statement.

## Licence

MIT, see [`LICENSE`](LICENSE).
