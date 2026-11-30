# Ease Studio

Ease Studio is a free After Effects panel for easing. Shape a bezier curve, spring or bounce, apply it to your keyframes, and give developers the same motion as code. It runs in After Effects 2020 (17.0) and later, on macOS and Windows.

<p>
  <img src="docs/images/panel-bezier.png" alt="Bezier mode, with 2 handles on the graph and the built-in presets below" width="260">
  <img src="docs/images/panel-spring.png" alt="Spring mode, with sliders for stiffness, damping, mass and velocity" width="260">
  <img src="docs/images/panel-dark.png" alt="Spring mode in the dark theme" width="260">
</p>

## Install

### Install from a release

1. Download `ease-studio-x.y.z.zip` from the [latest Ease Studio release](https://github.com/agitated/ease-studio/releases/latest) and unzip it.
2. Run the installer from inside the folder:
   - macOS: open Terminal in the folder and run `./install.sh`
   - Windows: right-click `install.ps1` and select Run with PowerShell. If Windows blocks it, run `powershell -ExecutionPolicy Bypass -File .\install.ps1`
3. Quit After Effects completely, then open it again.
4. Select Window → Extensions → Ease Studio.

To update, download the newer zip and run the installer again. Your presets stay where they are.

### Install from a clone to update with git

```bash
git clone https://github.com/agitated/ease-studio.git ~/ease-studio
~/ease-studio/install.sh --link            # macOS
# Windows: .\install.ps1 -Link
```

`--link` (or `-Link` on Windows) makes After Effects load the panel from your clone. To update, run `git -C ~/ease-studio pull`, then close and reopen the panel. If nothing changes, restart After Effects.

### Uninstall and other commands

- `./install.sh --remove` (Windows: `.\install.ps1 -Remove`) removes the panel. Your presets stay in your library folder.
- The installers turn on CEP debug mode (`PlayerDebugMode`). After Effects needs this to load panels that aren't signed by Adobe. You only change it once.

## Using the panel

The Apply bar stays at the bottom of the panel. It has:

- Apply
- the ease mode: In and out eases both keys of each pair, Out only eases the first key and In only eases the second
- Save, to add the curve to your library
- `</>`, to export the curve as code

A ball moves along the curve to preview the motion. Select ▶ or ⏸ on the graph to play or pause it. The panel remembers your choice.

The graph's ⋯ menu has Read curve from selected keys, Reverse, Make symmetric, Reset, and Separate X / Y curves.

### Bezier curves

- Drag the 2 handles to shape the curve. Drag above 1 or below 0 for overshoot or anticipation. Hold Shift to snap.
- Double-click a handle to reset it.
- Type or paste any `cubic-bezier()` value in the field under the graph.
- With 1 keyframe selected, Apply eases into and out of it.
- Separate X / Y curves, in the ⋯ menu, adds a second curve in magenta for the Y dimension. It works on Scale and other 2D or 3D properties. It works on Position once you separate its dimensions.

### Springs

- Set stiffness, damping, mass and starting velocity. The panel shows how long the spring takes to settle and its damping ratio.
- Bake adds the fewest keyframes that match the spring, shown as ◆ on the graph. They go inside the selected pair, so your timing stays the same.
- Expression adds a spring expression to the property, with `ES Stiffness`, `ES Damping` and `ES Mass` sliders on the layer. The spring reacts to the speed at which the layer reaches a keyframe, so set the keyframes before it to linear or ease in only.

### Bounces

- Choose how many bounces and how much each one loses, then bake them between 2 keys.

### Library

<img src="docs/images/panel-library.png" alt="The menu for a saved preset, with Apply, Export code, Rename, Edit tags, Share and Delete" align="right" width="220">

The library has 4 tabs:

- Presets has the built-in curves.
- Mine has the curves you save. Select Save to add the current curve with a name and tags.
- Shared has presets from a shared folder, described below. You can't edit them here. Right-click one to apply it, export it or save a copy to Mine.
- Recent has the last 10 curves you applied.

Select a preset to load it, or double-click it to apply it. Right-click a preset, or select ⋯ on it, to rename, tag, favourite, replace, share, export or delete it.

Drag presets to reorder them. Search by name, or by tag with `#`, for example `#entrance`.

The ⋯ menu next to the tabs imports and exports Ease Studio JSON files. Import also reads plain arrays of presets and design token files in the W3C format.

### Where your presets are saved

<img src="docs/images/panel-settings.png" alt="Settings, with the library folder, the shared folder and the theme" align="right" width="220">

Select the gear to open Settings and choose 2 folders.

The library folder keeps your own presets in 1 file, `presets.json`. It starts in `Documents/Ease Studio`. Choose a synced folder, such as Dropbox, Google Drive, iCloud Drive or OneDrive, to use the same presets on more than 1 computer.

If the folder you choose has no library, Ease Studio copies your presets into it. If it already has one, Ease Studio uses that library.

The shared folder is optional. Each `.json` file in it is 1 preset, and they show in the Shared tab. To share presets with a team, everyone chooses the same synced folder.

To share a preset, save it to Mine, then select ⋯ on it and select Share. Sharing adds a new file. It never replaces a file someone else added.

Ease Studio checks both folders every few seconds, so presets that arrive through sync appear without a restart.

A shared preset file looks like this:

```json
{ "name": "Card entrance", "type": "bezier", "params": [0.16, 1, 0.3, 1], "tags": ["ui", "entrance"] }
```

`type` is one of:

| `type` | `params` |
| --- | --- |
| `bezier` | `[x1, y1, x2, y2]` |
| `spring` | `mass`, `stiffness`, `damping`, `velocity` |
| `bounce` | `bounces`, `restitution` |

Files you export from the panel work too.

Your settings stay on each computer: folder choices, the last mode you used and your recent curves. They're saved in `~/Library/Application Support/EaseStudio/` on macOS and `%APPDATA%\EaseStudio\` on Windows.

### Code export

`</>` turns the current curve into code for:

- CSS: `cubic-bezier()`, or `linear()` for springs and bounces
- SwiftUI
- Jetpack Compose
- Android `PathInterpolator` and `SpringForce`
- Figma
- Lottie

To export your whole library as design tokens in the W3C format, use the ⋯ menu next to the library tabs.

### Stagger and batch

- Ease all keys eases every keyframe on the selected properties. If a layer has no properties selected, it eases every animated property on that layer.
- Stagger offsets the selected layers, or their keyframes, by a number of frames.
  - The order follows your selection, the layer order, or is random.
  - The spacing is even, or follows the current curve.
  - You can reverse the order.

You can undo every action in 1 step.

### Light and dark themes

The panel has a light theme in warm paper colours and a dark theme. Switch between them in Settings.

## Files

| Path | What it does |
| --- | --- |
| `CSXS/manifest.xml` | Tells After Effects about the panel (After Effects 2020 and later) |
| `jsx/host.jsx` | Runs inside After Effects: applies eases, bakes keys, staggers and adds expressions |
| `js/curve.js` | Bezier maths, and conversion to After Effects speed and influence |
| `js/physics.js` | Spring and bounce models, and keyframe baking |
| `js/export.js` | Code and design token export |
| `js/library.js` | Library and shared folders, settings and import |
| `js/editor.js` | Graph editor, preview and preset thumbnails |
| `js/main.js` | Connects the panel's controls |
| `css/style.css` | Panel styles and theme colours |
| `fonts/` | Plus Jakarta Sans, Mohave and JetBrains Mono, under the SIL Open Font License |

## Development

See [how to contribute to Ease Studio](CONTRIBUTING.md) to make changes and publish releases. GitHub Actions runs the tests and builds a zip on every push. Tagging a version such as `1.2.0` publishes a release.

Run the tests:

```bash
for t in curve physics export host library; do node test/$t.test.js; done
```

`test/host.test.js` runs `host.jsx` against a copy of the After Effects keyframe API. It checks that eased or baked keyframes move exactly like the curve.

You can work on the panel in a browser. Serve this folder with a local web server, for example `python3 -m http.server 5178`, and open it. The browser simulates After Effects actions. Inside After Effects, the panel's Chrome DevTools are at `http://localhost:8088`, set by the `.debug` file.

### How easing maps to After Effects

After Effects saves an ease as a speed and an influence on each keyframe, not as a bezier curve. For a segment with an average speed `avg = Δvalue / Δtime`:

- outgoing: `influence = x1 × 100`, `speed = (y1 / x1) × avg`
- incoming: `influence = (1 − x2) × 100`, `speed = ((1 − y2) / (1 − x2)) × avg`

Position uses the distance along the motion path. Properties with more than 1 dimension, such as Scale, get a separate speed for each dimension.

## Licence

Ease Studio uses the MIT licence, © Chris Agiasotis. You can use it, change it and include it in your own work. Read the [full MIT licence](LICENSE). The fonts use the SIL Open Font License.
