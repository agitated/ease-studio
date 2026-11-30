# Working on Ease Studio

Issues and pull requests are welcome.

## Set up once

```bash
git clone https://github.com/agitated/ease-studio.git
cd ease-studio
./install.sh --link        # Windows: .\install.ps1 -Link
```

`--link` points After Effects at your clone, so your edits load the next time you open the panel. You don't need to reinstall.

## Make a change

1. Branch off `main`.
2. Edit the files:
   - UI: `index.html`, `css/style.css`, `js/main.js`
   - Curve maths: `js/curve.js`, `js/physics.js`
   - Library folders and settings: `js/library.js`
   - After Effects actions: `jsx/host.jsx`
3. Close and reopen the panel (Window → Extensions → Ease Studio) to see the change.
   - For UI changes, you can also serve the folder with a local web server and open it in a browser. The browser simulates After Effects actions.
   - While the panel is open in After Effects, its DevTools are at `http://localhost:8088`.
4. Run the tests:
   ```bash
   for t in curve physics export host library; do node test/$t.test.js; done
   ```
5. Open a pull request. GitHub Actions runs the tests and builds a downloadable zip so reviewers can try it.

## Release a new version

Merge to `main`, then tag with a plain version number:

```bash
git tag 1.1.0
git push origin 1.1.0
```

You can also do this on GitHub: select Releases, then Draft a new release, type a new tag such as `1.1.0` and publish it.

GitHub Actions then builds `ease-studio-1.1.0.zip` and attaches it to the release. It adds the version to the manifest for you. People download that zip, unzip it and run the installer.

## Ground rules

- Keep `jsx/host.jsx` ES3. ExtendScript has no `let`, arrow functions or `JSON`.
- The panel runs in an older Chromium inside After Effects, so avoid `?.` and `??` in `js/`.
- Add or update a test in `test/` when you change maths, library or host behaviour. `host.test.js` copies the After Effects keyframe API.
- The UI follows a small design system. Surfaces are warm paper, actions are ink, and colour only marks changing values and status. Use the tokens in `css/style.css` instead of new hex values.
