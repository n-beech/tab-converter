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

The Irish tenor banjo is a mandolin an octave down, so mandolin and fiddle material moves across with the fret numbers intact; there is a test asserting exactly that. The plectrum banjo shares the five-string's top three strings, so five-string chord shapes transfer with the shape intact and the name moved.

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

Adding a kernel means adding a file under `src/kernels/`, registering it, and adding a `<script>` tag. The menus, tunings, styles and per-string options in the interface are all built from the registry, so nothing in the UI needs touching.

Registration validates the definition and throws on anything missing, so a malformed kernel fails at load rather than halfway through a conversion.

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

## Deploying

`index.html` sits at the repo root, so GitHub Pages works with no configuration: **Settings → Pages → Source: Deploy from a branch → main / (root)**.

`.github/workflows/pages.yml` does the same through Actions and runs the tests first. To use it instead, set **Source: GitHub Actions**.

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

## Counting use

Off by default. `src/analytics.js` does nothing at all until you put your GoatCounter code in `CONFIG.code`, and it skips counting entirely when the browser sends Do Not Track or Global Privacy Control. That check is ours rather than the service's, so it holds regardless of what the service does.

With a code set, three things become available:

| `CONFIG` flag | what it does |
| --- | --- |
| `badge` | total site views in the footer, from GoatCounter's public counter endpoint |
| `pairings` | one event per conversion, counted as `convert/guitar-to-banjo5` |
| `leaderboard` | reads those pairing counts back and shows a ranking on the page |

The pairing events are how you answer *which instruments do people actually convert between*: they arrive in the GoatCounter dashboard as paths, ranked by count, so the answer is the top of that list.

`leaderboard` is off by default because it asks the counter endpoint for one path per pairing, which is a request per pair and depends on event paths resolving there. Pairs that come back empty are skipped, so the worst case is that nothing appears.

Setup:

1. Make a site at goatcounter.com and note the code, the `MYCODE` in `MYCODE.goatcounter.com`.
2. For the badge, turn on **Allow adding visitor counts on your website** in the site settings; it is off by default so counts are not leaked unintentionally.
3. Put the code in `CONFIG.code` and push.

The counter endpoint caches for up to four hours, so a fresh conversion will not show up straight away.

Regardless of any of this, a running tally of your own pairings is kept in `localStorage` and shown in the footer. That never leaves the browser, works with the analytics switched off, and is per-device rather than per-person.

### What is sent

A pairing event carries two instrument ids and nothing else. The tab you paste, the tab that comes out, the tuning, the capo and the transposition all stay in the page. Nothing here uses cookies, so no consent banner is needed under GDPR or the revised Swiss FADP, but check your own obligations rather than taking a README's word for it.

## A note on what you convert

The tool does not care what you feed it, but tab for a copyrighted song is still that song. Convert material you wrote, material in the public domain, or material you have permission to use.

## Licence

MIT. See `LICENSE`.
