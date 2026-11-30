# Ease Studio

An After Effects (CEP) panel for easing: bezier curves, springs and bounces applied to keyframes, a personal library and a shared preset folder, code export for developers, and stagger tools. Written from scratch as a Flow-style alternative. Never copy code from Flow (aescripts), which is a licensed product.

Open source (MIT), hosted at github.com/agitated/ease-studio. Users and contributors are mostly motion designers, so keep changes small and explain them in plain language. See `CONTRIBUTING.md` for the human workflow and `README.md` for usage.

## Commands

```bash
for t in curve physics export host library; do node test/$t.test.js; done   # all tests, no dependencies
./install.sh --link          # make After Effects load this clone (restart AE once); Windows: .\install.ps1 -Link
scripts/package.sh 1.2.0     # build dist/ease-studio-1.2.0.zip locally
```

Preview the UI outside After Effects: serve this folder (`python3 -m http.server 5178`) and open `http://localhost:5178`. Host calls are mocked there and `Library` falls back to `localStorage`, so the Shared tab is always empty in the browser. Inside AE, DevTools is at `http://localhost:8088`.

CI (`.github/workflows/ci.yml`, GitHub Actions) runs the tests and builds the zip on every push. Pushing a tag like `1.2.0` also publishes a GitHub Release. **The test loop in `ci.yml` lists suites by name, so add any new `test/*.test.js` file there, in `CONTRIBUTING.md` and in `README.md`.**

## How it fits together

| File | Role |
| --- | --- |
| `js/curve.js` | Cubic-bezier maths, built-in presets, conversion to and from After Effects speed/influence. Pure, loadable in Node (UMD). |
| `js/physics.js` | Spring and bounce models, and `bake()`, which turns any model into the fewest keyframes within a tolerance. Pure. |
| `js/export.js` | Code snippets (CSS, SwiftUI, Compose, Android, Figma, Lottie) and W3C design tokens. Pure. |
| `js/library.js` | Library folder (`presets.json`, default `~/Documents/Ease Studio`), shared folder, settings (`~/Library/Application Support/EaseStudio/settings.json`), import parsing. Uses Node `fs` from CEP. |
| `js/editor.js` | Canvas graph editor, the preview ball and preset thumbnails. |
| `js/main.js` | Panel UI wiring and state (`S`). One big IIFE, no framework. |
| `js/cep.js` | `window.Host` bridge to After Effects (`evalScript`), with a mock when not inside AE. |
| `jsx/host.jsx` | ExtendScript that touches keyframes. Entry points are `es_apply`, `es_read`, `es_stagger`, `es_springExpr`. |
| `css/style.css` | Styles and theme tokens (light and dark). `--graph-*` tokens are read by `editor.js`. |
| `fonts/` | Bundled woff2 (Plus Jakarta Sans, Mohave, JetBrains Mono), SIL OFL. The panel works offline. |

Data flow: the panel builds a **plan** (normalised keys with slopes and influences, from `EaseCurve.bezierPlan` or `EasePhysics.bake`) and sends it to `es_apply`. A two-key plan eases an existing keyframe pair. A longer plan inserts new keys, which is how springs and bounces are baked.

## Rules and gotchas

- **`jsx/host.jsx` is ES3.** No `let`/`const`, arrow functions, template strings or built-in `JSON`; it has its own `ES.stringify`. It returns JSON text from every entry point and wraps work in an undo group.
- **The panel runs in AE's embedded Chromium** (CEP), which can be old. Avoid `?.`, `??` and very new APIs in `js/`. Run the modules through `node --check` after editing.
- **After Effects eases are speed + influence, not beziers.** `speed = slope × average speed`, `influence = handle length × 100`, clamped to 0.1–100 (`curve.js` and the "How the easing maps to After Effects" section of the README). Spatial properties (Position) measure speed along the motion path; `Position` only takes per-axis curves when its dimensions are separated.
- **When baking, work backwards through segments** so inserted keys don't shift the indexes still to be processed (`ES.bakeProp`).
- **Ease arrays must match the property's dimension count** (`ES.fitLen`); the mock in `test/host.test.js` throws if they don't, as AE does.
- **`test/host.test.js` mocks AE's keyframe API.** It cannot catch everything. Arrays are re-created inside the VM realm because ExtendScript's `instanceof Array` fails on arrays from another realm. After changing `host.jsx`, also try it in real After Effects.
- **Library writes are atomic** (temp file, then rename) and re-read the file first. Keep it that way.
- **Presets live in folders the user chooses.** `settings.folders.library` holds `presets.json` (editable, "Mine"); `settings.folders.shared` is an optional folder of one-preset `*.json` files ("Shared", read-only, id `shared-<filename>`). "Share…" calls `Library.writeSharedPreset()`, which never overwrites. Both are polled every 3s (`Library.watch` / `signature()`) because `fs.watch` is unreliable on synced cloud folders. Changing the library folder copies the current presets there if it has none (`setLibraryDir`). Presets from before 1.1 (`<settings dir>/presets.json`) are migrated once by `migrateLegacy()`.
- **Design system.** The UI follows the owner's Application style guide (agimedia repo, `design-system/STYLE.md`): warm paper on beige, ink as the only action colour (no blue), colour only for changing values (the cyan/magenta/yellow "value fill" on sliders) and status. Mohave for headings, Plus Jakarta Sans for UI, JetBrains Mono for every number. Small 32px controls because the panel is narrow. Theme is stored in `localStorage` (`es-theme`) so it can be set before first paint.
- **Keep the UI small.** The panel is narrow (about 320px) and the Apply bar is docked at the bottom on purpose. Put rarely used actions in the ⋯ menus rather than adding buttons.
- **Don't commit anything sensitive.** Presets are curve numbers only. No personal details, client work or credentials in presets, screenshots or tests.

## Releasing

1. Merge to `main` with the tests green.
2. `git tag 1.2.0 && git push origin 1.2.0` (plain `x.y.z`, no `v`).
3. The pipeline publishes the Release; `scripts/package.sh` stamps the version into the packaged `CSXS/manifest.xml`. Don't edit the version in the manifest by hand.

## Good first extensions

- Per-property default eases, or "ease out only" / "ease in only" shortcuts.
- A "Used in project" view that reads eases back from the whole comp.
- More export targets (React Native Reanimated, GSAP, Rive).
