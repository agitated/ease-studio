# Ease Studio

An After Effects panel for designing easing curves, applying them to keyframes and keeping a library of motion presets. Bezier easing plus springs, bounces, developer handoff and stagger tools. Free and open source under the MIT licence.

<p>
  <img src="docs/images/panel-bezier.png" alt="Bezier mode: drag the handles, pick a preset, press Apply" width="260">
  <img src="docs/images/panel-spring.png" alt="Spring mode: set stiffness and damping, bake to keyframes" width="260">
  <img src="docs/images/panel-dark.png" alt="The same panel in the dark theme" width="260">
</p>

Works in After Effects 2020 (17.0) and later, on macOS and Windows.

## Install

### Download a release (easiest)

1. Download `ease-studio-x.y.z.zip` from the [latest release](https://github.com/agitated/ease-studio/releases/latest) and unzip it.
2. Run the installer from inside the folder:
   - **macOS:** open Terminal in the folder and run `./install.sh`
   - **Windows:** right-click `install.ps1` → **Run with PowerShell** (or run `powershell -ExecutionPolicy Bypass -File .\install.ps1`)
3. Fully quit After Effects, reopen it, then open **Window → Extensions → Ease Studio**.

To update, download the newer zip and run the installer again. Your presets are kept.

### Clone and link (easy updates)

```bash
git clone https://github.com/agitated/ease-studio.git ~/ease-studio
~/ease-studio/install.sh --link            # macOS
# Windows: .\install.ps1 -Link
```

`--link` (or `-Link`) points After Effects straight at your clone. To update, run `git -C ~/ease-studio pull`, then close and reopen the panel. If the panel doesn't change, restart After Effects.

### Other commands

- `./install.sh --remove` (Windows: `.\install.ps1 -Remove`) uninstalls the panel. Your presets stay in your library folder.
- The installers switch on CEP debug mode (`PlayerDebugMode`), which unsigned panels need. It's a one-time change.

## Using it

The **Apply** bar stays docked at the bottom of the panel. It has:
- **Apply**
- the ease mode: **In and out** (both keys of each pair), **Out only** (first key) or **In only** (second key)
- **Save** to your library
- **</>** to export code

A ball travels along the curve to preview the motion. Use **▶ / ⏸** on the graph to play or pause it; the panel remembers your choice. The graph's **⋯** menu has Read curve from selected keys, Reverse, Make symmetric, Reset, and Separate X / Y curves.

**Bezier**

- Drag the two handles. Drag above 1 or below 0 for overshoot or anticipation, and hold Shift to snap.
- Double-click a handle to reset it.
- Edit or paste any `cubic-bezier()` in the field under the graph.
- With a single keyframe selected, Apply eases into and out of it.
- **Separate X / Y** (in the ⋯ menu) gives you a second curve (magenta) for the Y dimension. It works on Scale and other 2D or 3D properties, and on Position once its dimensions are separated.

**Spring**
- Set stiffness, damping, mass and initial velocity. The panel shows the natural duration and the damping ratio.
- **Bake keys** inserts the fewest keyframes that reproduce the spring (shown as ◆ on the graph) inside the selected pair, so your keyframe timing is kept.
- **Expression** adds a physical spring expression with `ES Stiffness / ES Damping / ES Mass` sliders on the layer. It reacts to the speed at which a keyframe is reached, so give the incoming keyframes linear or ease-in-only timing.

**Bounce**
- Choose the number of bounces and the elasticity, then bake them between two keys.

**Library**

<img src="docs/images/panel-library.png" alt="Right-click a saved preset to rename, tag, share or delete it" align="right" width="220">

- **Presets** are the built-in curves.
- **Mine** holds the curves you save. **Save** stores the current curve with a name and tags.
- **Click** a preset to load it and **double-click** to apply it. Right-click (or ⋯ on the card) to rename, tag, favourite, replace, share, export or delete.
- Drag cards to reorder them, and search by name or `#tag`.
- **Shared** shows presets from a shared folder (see below). They're read-only; right-click one to apply it, export it, or save a copy to Mine.
- **Recent** lists the last 10 curves you applied.
- ⋯ → **Import / Export** reads and writes Ease Studio JSON. Import also reads bare arrays and W3C design-token files.

### Where presets live

<img src="docs/images/panel-settings.png" alt="Settings: choose the library folder, the shared folder and the theme" align="right" width="220">

Open **Settings** (the gear) to choose both folders.

- **Library folder** holds your own presets in one file, `presets.json`. It starts in `Documents/Ease Studio`. Point it at a synced folder (Dropbox, Google Drive, iCloud Drive, OneDrive) to use the same presets on several machines. When you pick a folder that has no library yet, your current presets are copied into it; when it already has one, the panel uses it as it is.
- **Shared folder** is optional. Every `*.json` file in it is one preset and shows in the **Shared** tab. Point everyone on a team at the same synced folder. To add a preset, save it to **Mine**, then ⋯ on its card → **Share**. Sharing adds a new file and never overwrites someone else's.
- The panel checks both folders every few seconds, so changes that arrive through sync show up on their own.

A shared preset file looks like this:

```json
{ "name": "Card entrance", "type": "bezier", "params": [0.16, 1, 0.3, 1], "tags": ["ui", "entrance"] }
```

`type` is `bezier` (`params` = `[x1, y1, x2, y2]`), `spring` (`mass`, `stiffness`, `damping`, `velocity`) or `bounce` (`bounces`, `restitution`). Files exported from the panel also work.

Settings themselves (folder choices, the last mode, recents) stay on each machine in `~/Library/Application Support/EaseStudio/` (Windows: `%APPDATA%\EaseStudio\`).

**</>** turns the current curve into code for:
- CSS (`cubic-bezier()`, or `linear()` for springs and bounces)
- SwiftUI
- Jetpack Compose
- Android `PathInterpolator` / `SpringForce`
- Figma
- Lottie tangents

⋯ → *Export as design tokens* writes the whole library in W3C DTCG format.

**Stagger and batch**
- **Ease all keys** eases every key on the selected properties. If a layer has no properties selected, it eases every animated property on that layer.
- **Stagger** offsets the selected layers, or their keyframes, by N frames.
  - The order can follow your selection, the layer order, or be random.
  - The spacing can be even or follow the current curve.
  - You can reverse the order.

Every action is a single undo step.

**Light and dark.** The panel has a light (warm paper) and a dark theme. Switch in Settings.

## Files

| Path | Purpose |
| --- | --- |
| `CSXS/manifest.xml` | CEP manifest (After Effects 2020+) |
| `jsx/host.jsx` | ExtendScript: applies eases, bakes keys, staggers, adds expressions |
| `js/curve.js` | Bezier maths and conversion to AE speed/influence |
| `js/physics.js` | Spring/bounce models and keyframe baking |
| `js/export.js` | Code and design-token export |
| `js/library.js` | Library and shared folders, settings, import parsing |
| `js/editor.js` | Graph editor, preview and thumbnails |
| `js/main.js` | Panel UI wiring |
| `css/style.css` | Panel styles and theme tokens |
| `fonts/` | Plus Jakarta Sans, Mohave and JetBrains Mono (SIL OFL) |

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to make changes and cut releases. Every push runs the tests and builds a zip on GitHub Actions, and tagging `x.y.z` publishes a release.

```bash
for t in curve physics export host library; do node test/$t.test.js; done
```

`test/host.test.js` runs `host.jsx` against a mock of the After Effects keyframe API and checks that the eased or baked keyframes interpolate exactly like the curve.

To work on the UI outside AE, serve this folder with any local web server (for example `python3 -m http.server 5178`) and open it. Host calls are simulated there. Inside AE, the Chrome DevTools for the panel are at `http://localhost:8088` (from the `.debug` file).

### How the easing maps to After Effects

AE stores eases as a speed and an influence per keyframe, not as a bezier curve. For a segment with an average speed `avg = Δvalue / Δtime`:

- outgoing: `influence = x1 × 100`, `speed = (y1 / x1) × avg`
- incoming: `influence = (1 − x2) × 100`, `speed = ((1 − y2) / (1 − x2)) × avg`

Position uses the distance along the motion path. Multi-dimensional properties such as Scale get a separate speed for each dimension.

## Licence

MIT, © Chris Agiasotis. Use it, change it and ship it in your own work. See [LICENSE](LICENSE). The bundled fonts are under the SIL Open Font License.
