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
   - For the UI only, you can also serve the folder with any local web server and open it in a browser. AE actions are simulated there.
   - Use DevTools at `http://localhost:8088` while the panel is open in AE.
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

Or, on GitHub, **Releases → Draft a new release**, type a new tag such as `1.1.0` and publish. Either way, GitHub Actions builds `ease-studio-1.1.0.zip` and attaches it to the release. The version is stamped into the manifest automatically. People download that zip, unzip it and run the installer.

## Ground rules

- Keep `jsx/host.jsx` ES3. ExtendScript has no `let`, arrow functions or `JSON`.
- The panel runs in an older Chromium inside AE, so avoid `?.` and `??` in `js/`.
- Add or update a test in `test/` when you change maths, library or host behaviour. `host.test.js` mocks AE's keyframe API.
- The UI follows a small design system: warm paper surfaces, ink as the only action colour, colour only for changing values and status. Use the tokens in `css/style.css` rather than new hex values.
