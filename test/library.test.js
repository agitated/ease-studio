// Run: node test/library.test.js
// Loads js/library.js in a fake panel environment and checks library folders,
// migration from the old location, and shared-folder loading/writing.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'es-home-'));
const fakeOs = Object.assign({}, os, { homedir: () => home });
const nodeRequire = (m) => (m === 'os' ? fakeOs : require(m));

function load() {
  const window = { Host: { inAE: true, nodeRequire }, EaseCurve: require('../js/curve.js') };
  window.window = window;
  const ctx = vm.createContext({ window, navigator: { platform: 'MacIntel' }, localStorage: {}, console, process });
  vm.runInContext('var Host = window.Host; var EaseCurve = window.EaseCurve;', ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/library.js'), 'utf8'), ctx);
  return window.Library;
}
const plain = (o) => JSON.parse(JSON.stringify(o));

// ---- default folder and migration from the pre-1.1 location ----------------------
const legacyDir = path.join(home, 'Library', 'Application Support', 'EaseStudio');
fs.mkdirSync(legacyDir, { recursive: true });
fs.writeFileSync(path.join(legacyDir, 'presets.json'), JSON.stringify({ version: 1, presets: [{ name: 'Old one', type: 'bezier', params: [0.2, 0, 0, 1] }] }));

let L = load();
L.useFolders({});
assert.strictEqual(L.libraryDir(), path.join(home, 'Documents', 'Ease Studio'));
assert.strictEqual(L.personalFile(), path.join(home, 'Documents', 'Ease Studio', 'presets.json'));
assert.strictEqual(L.migrateLegacy(), true, 'old presets copied to the library folder');
assert.strictEqual(L.migrateLegacy(), false, 'migration runs once');
assert.deepStrictEqual(Array.from(L.loadLib(L.personalFile()).presets.map(p => p.name)), ['Old one']);

// ---- moving the library to another (e.g. synced) folder copies presets over -------
const synced = path.join(home, 'Dropbox', 'Motion');
fs.mkdirSync(synced, { recursive: true });
assert.strictEqual(L.setLibraryDir(synced), 'copied');
assert.strictEqual(L.libraryDir(), synced);
assert.deepStrictEqual(Array.from(L.loadLib(L.personalFile()).presets.map(p => p.name)), ['Old one']);

// ...and opening a folder that already has a library uses its presets as they are
const other = path.join(home, 'Other');
fs.mkdirSync(other);
fs.writeFileSync(path.join(other, 'presets.json'), JSON.stringify({ version: 1, presets: [{ name: 'Theirs', type: 'bounce', params: { bounces: 2 } }] }));
assert.strictEqual(L.setLibraryDir(other), 'opened');
assert.deepStrictEqual(Array.from(L.loadLib(L.personalFile()).presets.map(p => p.name)), ['Theirs']);

// settings remember folders
L.saveSettings({ ui: {}, recents: [], folders: { library: other, shared: null } });
assert.deepStrictEqual(plain(load().loadSettings().folders), { library: other, shared: null });

// ---- shared folder -------------------------------------------------------------------
const shared = path.join(home, 'Shared');
fs.mkdirSync(shared);
fs.writeFileSync(path.join(shared, 'card-entrance.json'), JSON.stringify({ name: 'Card entrance', type: 'bezier', params: [0.16, 1, 0.3, 1], tags: ['ui'] }));
fs.writeFileSync(path.join(shared, 'pop.json'), JSON.stringify({ name: 'Pop', type: 'spring', params: { stiffness: 300, damping: 10 } }));
fs.writeFileSync(path.join(shared, 'broken.json'), '{ nope');
fs.writeFileSync(path.join(shared, 'README.md'), '# ignored');

L = load();
assert.deepStrictEqual(plain(L.loadShared()), { presets: [], errors: [], missing: false }, 'no shared folder set');
L.useFolders({ library: other, shared });
const s1 = L.loadShared();
assert.deepStrictEqual(Array.from(s1.presets.map(p => p.name)), ['Card entrance', 'Pop']);
assert.deepStrictEqual(Array.from(s1.errors), ['broken.json']);
assert.ok(s1.presets.every(p => p.readOnly && p.id.startsWith('shared-')));
assert.strictEqual(s1.presets[1].params.mass, 1, 'spring defaults filled in');

// sharing never overwrites an existing file
const sig = L.signature();
const f1 = L.writeSharedPreset({ name: 'Card entrance', type: 'bezier', params: [0.1, 0, 0.2, 1], tags: [] });
assert.strictEqual(path.basename(f1), 'card-entrance-2.json');
assert.deepStrictEqual(plain(JSON.parse(fs.readFileSync(f1, 'utf8'))), { name: 'Card entrance', type: 'bezier', params: [0.1, 0, 0.2, 1] });
assert.strictEqual(L.loadShared().presets.length, 3);
assert.notStrictEqual(L.signature(), sig, 'signature changes when the shared folder changes');

// a shared folder that has gone (unmounted drive, renamed) is reported, not thrown
L.setSharedDir(path.join(home, 'Gone'));
assert.strictEqual(L.loadShared().missing, true);

fs.rmSync(home, { recursive: true });
console.log('library tests passed');
